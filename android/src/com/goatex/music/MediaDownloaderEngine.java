package com.goatex.music;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure Android native media inspector & downloader (YouTube Innertube, TikTok, Facebook, Direct/OG)
 * with parallel adaptive Video+Audio download & hardware MediaMuxer MP4/M4A creation.
 */
final class MediaDownloaderEngine {

    private static final String IOS_UA =
            "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)";
    private static final String CHROME_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

    interface ProgressListener {
        void onProgress(String status, int percent, String speed, String eta, String detail);
    }

    static final class ResolvedStream {
        long expiresAt;
        String canonicalUrl;
        String title;
        String uploader;
        String extractor;
        double duration;
        String thumbnailUrl;
        String thumbnailDataUrl;
        List<Integer> heights = new ArrayList<>();
        // height -> video-only H.264 stream (YouTube) or direct muxed video
        TreeMap<Integer, String> adaptiveVideoByHeight = new TreeMap<>(Collections.reverseOrder());
        String adaptiveAudioUrl;
        TreeMap<Integer, String> muxedVideoByHeight = new TreeMap<>(Collections.reverseOrder());
        String directVideoUrl;
        String directAudioUrl;
        String audioExtension = "m4a";
        String requestUserAgent = CHROME_UA;
    }

    static final class DownloadOutcome {
        boolean success;
        boolean canceled;
        File tempMediaFile;
        String ext;
        String mimeType;
        String title;
        String uploader;
        String error;
    }

    private final Map<String, ResolvedStream> inspectCache = new ConcurrentHashMap<>();
    private final Map<String, AtomicBoolean> canceledJobs = new ConcurrentHashMap<>();

    void cancelJob(String jobId) {
        if (jobId == null) return;
        AtomicBoolean flag = canceledJobs.get(jobId);
        if (flag != null) flag.set(true);
    }

    static String extractValidHttpUrl(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        Matcher m = Pattern.compile("https?://[^\\s\"'<>]+", Pattern.CASE_INSENSITIVE).matcher(trimmed);
        String candidate;
        if (m.find()) {
            candidate = m.group(0);
        } else if (trimmed.matches("^[\\w.-]+\\.[a-zA-Z]{2,}(/.*)?$")) {
            candidate = "https://" + trimmed;
        } else {
            candidate = trimmed;
        }
        try {
            URL u = new URL(candidate);
            String p = u.getProtocol().toLowerCase(Locale.ROOT);
            if (!"http".equals(p) && !"https".equals(p)) return null;
            return u.toString();
        } catch (Exception e) {
            return null;
        }
    }

    JSONObject inspectUrl(String rawUrl) {
        JSONObject out = new JSONObject();
        try {
            String validUrl = extractValidHttpUrl(rawUrl);
            if (validUrl == null) {
                out.put("success", false);
                out.put("url", rawUrl != null ? rawUrl : "");
                out.put("error", "Lien invalide — colle une URL complète commençant par https://");
                return out;
            }

            ResolvedStream cached = inspectCache.get(validUrl);
            if (cached != null && cached.expiresAt > System.currentTimeMillis()) {
                return toInspectJson(cached);
            }

            ResolvedStream resolved = resolveUrl(validUrl);
            if (resolved == null) {
                out.put("success", false);
                out.put("url", validUrl);
                out.put("error", "Impossible d’extraire cette vidéo ou ce son depuis ce lien.");
                return out;
            }

            if (resolved.thumbnailUrl != null && resolved.thumbnailDataUrl == null) {
                resolved.thumbnailDataUrl = fetchCompressedThumbnail(resolved.thumbnailUrl);
            }
            resolved.expiresAt = System.currentTimeMillis() + 15 * 60_000L;
            inspectCache.put(validUrl, resolved);
            inspectCache.put(resolved.canonicalUrl, resolved);
            return toInspectJson(resolved);
        } catch (Exception e) {
            try {
                out.put("success", false);
                out.put("url", rawUrl != null ? rawUrl : "");
                out.put("error", e.getMessage() != null ? e.getMessage() : "Erreur d’analyse du lien.");
            } catch (Exception ignored) {
            }
            return out;
        }
    }

    DownloadOutcome executeDownload(
            String jobId,
            String rawUrl,
            String mode,
            String videoQuality,
            String audioFormat,
            String hintTitle,
            File workDir,
            ExecutorService pool,
            ProgressListener listener
    ) {
        DownloadOutcome outcome = new DownloadOutcome();
        AtomicBoolean cancelFlag = new AtomicBoolean(false);
        canceledJobs.put(jobId, cancelFlag);

        try {
            String validUrl = extractValidHttpUrl(rawUrl);
            if (validUrl == null) {
                outcome.error = "Lien URL invalide.";
                return outcome;
            }

            listener.onProgress("preparing", 2, null, null, "Connexion au flux média…");

            ResolvedStream stream = inspectCache.get(validUrl);
            if (stream == null || stream.expiresAt <= System.currentTimeMillis()) {
                stream = resolveUrl(validUrl);
                if (stream != null) {
                    stream.expiresAt = System.currentTimeMillis() + 15 * 60_000L;
                    inspectCache.put(validUrl, stream);
                }
            }
            if (stream == null) {
                outcome.error = "Lien non reconnu ou flux protégé.";
                return outcome;
            }

            String finalTitle = (hintTitle != null && !hintTitle.trim().isEmpty()) ? hintTitle.trim() : stream.title;
            outcome.title = finalTitle;
            outcome.uploader = stream.uploader;
            String ua = stream.requestUserAgent != null ? stream.requestUserAgent : CHROME_UA;

            boolean isAudioOnly = "audio".equalsIgnoreCase(mode);

            if (isAudioOnly) {
                // 1. Direct audio stream available (YouTube M4A 140 or TikTok MP3 or Direct Audio)
                if (stream.directAudioUrl != null || stream.adaptiveAudioUrl != null) {
                    String aUrl = stream.directAudioUrl != null ? stream.directAudioUrl : stream.adaptiveAudioUrl;
                    String ext = stream.directAudioUrl != null ? stream.audioExtension : "m4a";
                    File rawAudio = new File(workDir, "dl_aud_" + jobId + "." + ext);
                    downloadSingleToFile(aUrl, rawAudio, ua, cancelFlag, (rec, tot, bps) -> {
                        int pct = tot > 0 ? Math.min(95, Math.max(5, (int) ((rec * 90L) / tot) + 5)) : 45;
                        listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Téléchargement audio…");
                    });
                    if (cancelFlag.get()) {
                        outcome.canceled = true;
                        rawAudio.delete();
                        return outcome;
                    }
                    outcome.success = true;
                    outcome.tempMediaFile = rawAudio;
                    outcome.ext = ext;
                    outcome.mimeType = "mp3".equals(ext) ? "audio/mpeg" : "audio/mp4";
                    return outcome;
                }

                // 2. Video-only source (e.g. Facebook MP4) -> download MP4 & strip audio track natively via MediaMuxer
                String vUrl = stream.directVideoUrl != null ? stream.directVideoUrl
                        : (!stream.muxedVideoByHeight.isEmpty() ? stream.muxedVideoByHeight.firstEntry().getValue() : null);
                if (vUrl == null) {
                    outcome.error = "Flux audio introuvable pour ce lien.";
                    return outcome;
                }
                File tmpVid = new File(workDir, "dl_src_" + jobId + ".mp4");
                File outM4a = new File(workDir, "dl_ext_" + jobId + ".m4a");
                downloadSingleToFile(vUrl, tmpVid, ua, cancelFlag, (rec, tot, bps) -> {
                    int pct = tot > 0 ? Math.min(86, Math.max(5, (int) ((rec * 82L) / tot) + 4)) : 40;
                    listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Récupération du flux audio…");
                });
                if (cancelFlag.get()) {
                    outcome.canceled = true;
                    tmpVid.delete();
                    return outcome;
                }
                listener.onProgress("processing", 92, null, null, "Extraction de la piste audio (Android Natif)…");
                extractAudioTrackToM4a(tmpVid, outM4a);
                tmpVid.delete();
                outcome.success = true;
                outcome.tempMediaFile = outM4a;
                outcome.ext = "m4a";
                outcome.mimeType = "audio/mp4";
                return outcome;
            }

            // VIDEO + AUDIO MODE (MP4)
            int maxH = 1080;
            try {
                if (videoQuality != null && videoQuality.matches("\\d+")) {
                    maxH = Integer.parseInt(videoQuality);
                } else if ("best".equalsIgnoreCase(videoQuality)) {
                    maxH = 4320;
                }
            } catch (Exception ignored) {
            }

            // Case A: Adaptive H.264 video + M4A audio (YouTube HD 1080p/720p/480p) -> parallel download + MediaMuxer!
            String adaptVidUrl = pickBestForHeight(stream.adaptiveVideoByHeight, maxH);
            if (adaptVidUrl != null && stream.adaptiveAudioUrl != null) {
                File tmpV = new File(workDir, "dl_v_" + jobId + ".mp4");
                File tmpA = new File(workDir, "dl_a_" + jobId + ".m4a");
                File muxed = new File(workDir, "dl_mux_" + jobId + ".mp4");
                try {
                    final AtomicLong bytesV = new AtomicLong(0);
                    final AtomicLong bytesA = new AtomicLong(0);
                    final AtomicLong totalV = new AtomicLong(0);
                    final AtomicLong totalA = new AtomicLong(0);
                    final long tStart = System.currentTimeMillis();
                    final AtomicLong lastEmit = new AtomicLong(0);

                    String vidUrlFinal = adaptVidUrl;
                    String audUrlFinal = stream.adaptiveAudioUrl;

                    Future<?> fV = pool.submit(() -> {
                        downloadSingleToFile(vidUrlFinal, tmpV, ua, cancelFlag, (rec, tot, _bps) -> {
                            bytesV.set(rec);
                            if (tot > 0) totalV.set(tot);
                            emitCombinedProgress(bytesV.get() + bytesA.get(), totalV.get() + totalA.get(), tStart, lastEmit, listener);
                        });
                        return null;
                    });
                    Future<?> fA = pool.submit(() -> {
                        downloadSingleToFile(audUrlFinal, tmpA, ua, cancelFlag, (rec, tot, _bps) -> {
                            bytesA.set(rec);
                            if (tot > 0) totalA.set(tot);
                            emitCombinedProgress(bytesV.get() + bytesA.get(), totalV.get() + totalA.get(), tStart, lastEmit, listener);
                        });
                        return null;
                    });

                    fV.get();
                    fA.get();

                    if (cancelFlag.get()) {
                        outcome.canceled = true;
                        tmpV.delete();
                        tmpA.delete();
                        return outcome;
                    }

                    listener.onProgress("processing", 93, null, null, "Assemblage Vidéo + Audio (MP4)…");
                    muxVideoAndAudio(tmpV, tmpA, muxed);
                    tmpV.delete();
                    tmpA.delete();

                    outcome.success = true;
                    outcome.tempMediaFile = muxed;
                    outcome.ext = "mp4";
                    outcome.mimeType = "video/mp4";
                    return outcome;
                } catch (Exception muxOrNetErr) {
                    tmpV.delete();
                    tmpA.delete();
                    muxed.delete();
                    if (cancelFlag.get()) {
                        outcome.canceled = true;
                        return outcome;
                    }
                    // Fallback seamlessly to single muxed MP4 format if available
                    if (stream.muxedVideoByHeight.isEmpty() && stream.directVideoUrl == null) {
                        throw muxOrNetErr;
                    }
                }
            }

            // Case B: Single direct MP4 file (TikTok, Facebook, YouTube itag 18 fallback, Direct/OG)
            String directVid = pickBestForHeight(stream.muxedVideoByHeight, maxH);
            if (directVid == null) directVid = stream.directVideoUrl;
            if (directVid == null) {
                outcome.error = "Flux vidéo MP4 introuvable.";
                return outcome;
            }
            File tmpOut = new File(workDir, "dl_mp4_" + jobId + ".mp4");
            downloadSingleToFile(directVid, tmpOut, ua, cancelFlag, (rec, tot, bps) -> {
                int pct = tot > 0 ? Math.min(95, Math.max(5, (int) ((rec * 90L) / tot) + 5)) : 45;
                listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Téléchargement vidéo MP4…");
            });
            if (cancelFlag.get()) {
                outcome.canceled = true;
                tmpOut.delete();
                return outcome;
            }
            outcome.success = true;
            outcome.tempMediaFile = tmpOut;
            outcome.ext = "mp4";
            outcome.mimeType = "video/mp4";
            return outcome;

        } catch (Exception e) {
            if (cancelFlag.get()) {
                outcome.canceled = true;
            } else {
                outcome.error = e.getMessage() != null ? e.getMessage() : "Téléchargement échoué.";
            }
            return outcome;
        } finally {
            canceledJobs.remove(jobId);
        }
    }

    private ResolvedStream resolveUrl(String validUrl) {
        ResolvedStream r = resolveYouTube(validUrl);
        if (r != null) return r;
        r = resolveTikTok(validUrl);
        if (r != null) return r;
        r = resolveFacebook(validUrl);
        if (r != null) return r;
        r = resolveDirectOrOpenGraph(validUrl);
        return r;
    }

    private ResolvedStream resolveYouTube(String url) {
        Matcher m = Pattern.compile(
                "(?:youtu\\.be/|youtube\\.com/(?:watch\\?.*v=|shorts/|embed/|live/)|music\\.youtube\\.com/watch\\?.*v=)([A-Za-z0-9_-]{11})",
                Pattern.CASE_INSENSITIVE
        ).matcher(url);
        if (!m.find()) return null;
        String videoId = m.group(1);

        HttpURLConnection conn = null;
        try {
            URL ep = new URL("https://www.youtube.com/youtubei/v1/player?prettyPrint=false");
            conn = (HttpURLConnection) ep.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(9000);
            conn.setReadTimeout(10000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("User-Agent", IOS_UA);

            JSONObject client = new JSONObject()
                    .put("clientName", "IOS")
                    .put("clientVersion", "20.10.4")
                    .put("deviceModel", "iPhone16,2")
                    .put("hl", "fr")
                    .put("gl", "FR");
            JSONObject body = new JSONObject()
                    .put("videoId", videoId)
                    .put("context", new JSONObject().put("client", client));

            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (conn.getResponseCode() != 200) return null;

            String raw = readStreamUtf8(conn.getInputStream());
            JSONObject json = new JSONObject(raw);
            JSONObject play = json.optJSONObject("playabilityStatus");
            if (play == null || !"OK".equals(play.optString("status"))) return null;

            JSONObject details = json.optJSONObject("videoDetails");
            JSONObject sd = json.optJSONObject("streamingData");
            if (details == null || sd == null) return null;

            ResolvedStream rs = new ResolvedStream();
            rs.canonicalUrl = "https://www.youtube.com/watch?v=" + videoId;
            rs.title = details.optString("title", "Vidéo YouTube");
            rs.uploader = details.optString("author", "YouTube");
            rs.extractor = "YouTube";
            rs.duration = details.optDouble("lengthSeconds", 0);
            rs.requestUserAgent = IOS_UA;

            JSONObject thumbObj = details.optJSONObject("thumbnail");
            JSONArray thumbs = thumbObj != null ? thumbObj.optJSONArray("thumbnails") : null;
            if (thumbs != null && thumbs.length() > 0) {
                rs.thumbnailUrl = thumbs.getJSONObject(thumbs.length() - 1).optString("url", null);
            } else {
                rs.thumbnailUrl = "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg";
            }

            Set<Integer> heightSet = new HashSet<>();
            JSONArray formats = sd.optJSONArray("formats");
            if (formats != null) {
                for (int i = 0; i < formats.length(); i++) {
                    JSONObject f = formats.optJSONObject(i);
                    if (f == null) continue;
                    String fUrl = f.optString("url", "");
                    String mime = f.optString("mimeType", "");
                    int h = normalizeHeight(f.optInt("height", 0));
                    if (!fUrl.isEmpty() && mime.startsWith("video/mp4") && h > 0) {
                        rs.muxedVideoByHeight.put(h, fUrl);
                        heightSet.add(h);
                    }
                }
            }

            JSONArray adaptive = sd.optJSONArray("adaptiveFormats");
            int bestAudioBr = -1;
            if (adaptive != null) {
                for (int i = 0; i < adaptive.length(); i++) {
                    JSONObject f = adaptive.optJSONObject(i);
                    if (f == null) continue;
                    String fUrl = f.optString("url", "");
                    String mime = f.optString("mimeType", "");
                    if (fUrl.isEmpty()) continue;

                    if (mime.startsWith("video/mp4") && mime.contains("avc1")) {
                        int h = normalizeHeight(f.optInt("height", 0));
                        if (h > 0 && !rs.adaptiveVideoByHeight.containsKey(h)) {
                            rs.adaptiveVideoByHeight.put(h, fUrl);
                            heightSet.add(h);
                        }
                    } else if (mime.startsWith("audio/mp4")) {
                        int br = f.optInt("bitrate", 0);
                        int itag = f.optInt("itag", 0);
                        if (itag == 140 || br > bestAudioBr) {
                            bestAudioBr = (itag == 140) ? Integer.MAX_VALUE : br;
                            rs.adaptiveAudioUrl = fUrl;
                        }
                    }
                }
            }

            rs.heights.addAll(heightSet);
            Collections.sort(rs.heights, Collections.reverseOrder());
            if (rs.heights.isEmpty()) {
                rs.heights.add(720);
                rs.heights.add(360);
            }
            if (rs.adaptiveVideoByHeight.isEmpty() && rs.muxedVideoByHeight.isEmpty() && rs.adaptiveAudioUrl == null) {
                return null;
            }
            return rs;
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private ResolvedStream resolveTikTok(String url) {
        try {
            String host = new URL(url).getHost().toLowerCase(Locale.ROOT);
            if (!host.endsWith("tiktok.com")) return null;

            String api = "https://www.tikwm.com/api/?url=" + URLEncoder.encode(url, "UTF-8") + "&hd=1";
            HttpURLConnection conn = openUrl(api, CHROME_UA, false);
            if (conn.getResponseCode() != 200) {
                conn.disconnect();
                return null;
            }
            String raw = readStreamUtf8(conn.getInputStream());
            conn.disconnect();
            JSONObject root = new JSONObject(raw);
            if (root.optInt("code", -1) != 0) return null;
            JSONObject d = root.optJSONObject("data");
            if (d == null) return null;

            String hd = d.optString("hdplay", "");
            String sd = d.optString("play", "");
            String music = d.optString("music", "");
            if (hd.isEmpty() && sd.isEmpty()) return null;

            JSONObject author = d.optJSONObject("author");
            ResolvedStream rs = new ResolvedStream();
            rs.canonicalUrl = url;
            rs.title = d.optString("title", "").trim();
            if (rs.title.isEmpty()) rs.title = "TikTok_" + d.optString("id", String.valueOf(System.currentTimeMillis()));
            rs.uploader = author != null ? author.optString("nickname", "TikTok") : "TikTok";
            rs.extractor = "TikTok";
            rs.duration = d.optDouble("duration", 0);
            rs.thumbnailUrl = d.optString("cover", null);
            rs.directVideoUrl = !hd.isEmpty() ? hd : sd;
            if (!hd.isEmpty()) {
                rs.muxedVideoByHeight.put(1080, hd);
                rs.heights.add(1080);
            }
            if (!sd.isEmpty()) {
                rs.muxedVideoByHeight.put(720, sd);
                if (!rs.heights.contains(720)) rs.heights.add(720);
            }
            if (!music.isEmpty()) {
                rs.directAudioUrl = music;
                rs.audioExtension = "mp3";
            }
            rs.requestUserAgent = CHROME_UA;
            return rs;
        } catch (Exception e) {
            return null;
        }
    }

    private ResolvedStream resolveFacebook(String url) {
        try {
            String host = new URL(url).getHost().toLowerCase(Locale.ROOT);
            if (!host.contains("facebook.com") && !"fb.watch".equals(host) && !"fb.me".equals(host)) {
                return null;
            }
            HttpURLConnection conn = openUrl(url, CHROME_UA, true);
            if (conn.getResponseCode() >= 400) {
                conn.disconnect();
                return null;
            }
            String html = readStreamUtf8(conn.getInputStream());
            conn.disconnect();

            String hd = extractFirstJsonUrl(html, "\"(?:browser_native_hd_url|playable_url_quality_hd|hd_src)\"\\s*:\\s*\"([^\"]+)\"");
            String sd = extractFirstJsonUrl(html, "\"(?:browser_native_sd_url|playable_url|sd_src)\"\\s*:\\s*\"([^\"]+)\"");
            if (hd == null && sd == null) return null;

            String title = extractMeta(html, "og:title");
            if (title == null || title.isEmpty()) title = "Vidéo Facebook";
            String thumb = extractMeta(html, "og:image");

            ResolvedStream rs = new ResolvedStream();
            rs.canonicalUrl = url;
            rs.title = decodeHtmlEntities(title);
            rs.uploader = "Facebook";
            rs.extractor = "Facebook";
            rs.thumbnailUrl = thumb != null ? decodeHtmlEntities(thumb) : null;
            rs.directVideoUrl = hd != null ? hd : sd;
            if (hd != null) {
                rs.muxedVideoByHeight.put(720, hd);
                rs.heights.add(720);
            }
            if (sd != null) {
                rs.muxedVideoByHeight.put(480, sd);
                rs.heights.add(480);
            }
            rs.requestUserAgent = CHROME_UA;
            return rs;
        } catch (Exception e) {
            return null;
        }
    }

    private ResolvedStream resolveDirectOrOpenGraph(String url) {
        try {
            String low = new URL(url).getPath().toLowerCase(Locale.ROOT);
            if (low.matches(".*\\.(mp4|webm|mov|m4v|mp3|m4a|wav|flac|ogg)$")) {
                boolean isAudio = low.matches(".*\\.(mp3|m4a|wav|flac|ogg)$");
                ResolvedStream rs = new ResolvedStream();
                rs.canonicalUrl = url;
                rs.title = "Média direct";
                rs.uploader = new URL(url).getHost();
                rs.extractor = "Lien direct";
                if (isAudio) {
                    rs.directAudioUrl = url;
                    rs.audioExtension = low.substring(low.lastIndexOf('.') + 1);
                } else {
                    rs.directVideoUrl = url;
                    rs.heights.add(1080);
                    rs.heights.add(720);
                }
                return rs;
            }

            HttpURLConnection conn = openUrl(url, CHROME_UA, true);
            if (conn.getResponseCode() >= 400) {
                conn.disconnect();
                return null;
            }
            String html = readStreamUtf8(conn.getInputStream());
            conn.disconnect();

            String vid = extractMeta(html, "og:video:secure_url");
            if (vid == null) vid = extractMeta(html, "og:video");
            if (vid == null) vid = extractMeta(html, "twitter:player:stream");
            if (vid == null) {
                Matcher m = Pattern.compile("(https?://[^\"'\\s<>]+\\.mp4[^\"'\\s<>]*)").matcher(html);
                if (m.find()) vid = m.group(1);
            }
            if (vid == null) return null;

            String title = extractMeta(html, "og:title");
            String thumb = extractMeta(html, "og:image");
            ResolvedStream rs = new ResolvedStream();
            rs.canonicalUrl = url;
            rs.title = title != null && !title.isEmpty() ? decodeHtmlEntities(title) : "Vidéo Web";
            rs.uploader = new URL(url).getHost();
            rs.extractor = "Web";
            rs.thumbnailUrl = thumb != null ? decodeHtmlEntities(thumb) : null;
            rs.directVideoUrl = decodeHtmlEntities(vid);
            rs.heights.add(720);
            rs.heights.add(480);
            return rs;
        } catch (Exception e) {
            return null;
        }
    }

    private JSONObject toInspectJson(ResolvedStream rs) throws Exception {
        JSONObject o = new JSONObject();
        o.put("success", true);
        o.put("url", rs.canonicalUrl);
        o.put("title", rs.title);
        o.put("uploader", rs.uploader);
        o.put("duration", rs.duration);
        o.put("extractor", rs.extractor);
        if (rs.thumbnailDataUrl != null) o.put("thumbnailDataUrl", rs.thumbnailDataUrl);
        JSONArray arr = new JSONArray();
        for (Integer h : rs.heights) arr.put(h);
        o.put("videoHeights", arr);
        return o;
    }

    private interface ByteProgress {
        void onBytes(long received, long total, double bytesPerSec);
    }

    private static void downloadSingleToFile(
            String urlStr,
            File dest,
            String ua,
            AtomicBoolean cancelFlag,
            ByteProgress cb
    ) throws IOException {
        HttpURLConnection conn = null;
        try {
            String cur = urlStr;
            for (int hop = 0; hop < 6; hop++) {
                conn = (HttpURLConnection) new URL(cur).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(25000);
                conn.setRequestProperty("User-Agent", ua);
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (loc == null || loc.isEmpty()) throw new IOException("Redirection vide");
                    cur = new URL(new URL(cur), loc).toString();
                    continue;
                }
                break;
            }
            if (conn == null) throw new IOException("Connexion impossible");
            int status = conn.getResponseCode();
            if (status >= 400) throw new IOException("Erreur HTTP " + status);

            long total = conn.getContentLengthLong();
            long received = 0;
            long started = System.currentTimeMillis();
            long lastCb = 0;
            byte[] buf = new byte[32768];

            try (InputStream is = conn.getInputStream();
                 FileOutputStream fos = new FileOutputStream(dest)) {
                int n;
                while ((n = is.read(buf)) > 0) {
                    if (cancelFlag.get()) throw new IOException("Annulé");
                    fos.write(buf, 0, n);
                    received += n;
                    long now = System.currentTimeMillis();
                    if (now - lastCb >= 220) {
                        lastCb = now;
                        double elapsed = Math.max(0.25, (now - started) / 1000.0);
                        cb.onBytes(received, total, received / elapsed);
                    }
                }
            }
            cb.onBytes(received, total > 0 ? total : received, 0);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void emitCombinedProgress(
            long rec,
            long tot,
            long tStart,
            AtomicLong lastEmit,
            ProgressListener listener
    ) {
        long now = System.currentTimeMillis();
        long prev = lastEmit.get();
        if (now - prev < 240 || !lastEmit.compareAndSet(prev, now)) return;
        double elapsed = Math.max(0.25, (now - tStart) / 1000.0);
        double bps = rec / elapsed;
        int pct = tot > 0 ? Math.min(90, Math.max(5, (int) ((rec * 86L) / tot) + 4)) : 45;
        listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Téléchargement HD en parallèle…");
    }

    private static void muxVideoAndAudio(File videoFile, File audioFile, File outMp4) throws IOException {
        MediaExtractor exV = new MediaExtractor();
        MediaExtractor exA = new MediaExtractor();
        MediaMuxer muxer = null;
        try {
            exV.setDataSource(videoFile.getAbsolutePath());
            exA.setDataSource(audioFile.getAbsolutePath());

            int vIdx = findTrack(exV, "video/");
            int aIdx = findTrack(exA, "audio/");
            if (vIdx < 0 || aIdx < 0) throw new IOException("Pistes vidéo/audio introuvables pour assemblage MP4");

            exV.selectTrack(vIdx);
            exA.selectTrack(aIdx);

            muxer = new MediaMuxer(outMp4.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxV = muxer.addTrack(exV.getTrackFormat(vIdx));
            int muxA = muxer.addTrack(exA.getTrackFormat(aIdx));
            muxer.start();

            copyExtractorTrack(exV, muxer, muxV);
            copyExtractorTrack(exA, muxer, muxA);
            muxer.stop();
        } finally {
            if (muxer != null) {
                try {
                    muxer.release();
                } catch (Exception ignored) {
                }
            }
            try {
                exV.release();
            } catch (Exception ignored) {
            }
            try {
                exA.release();
            } catch (Exception ignored) {
            }
        }
    }

    private static void extractAudioTrackToM4a(File videoFile, File outM4a) throws IOException {
        MediaExtractor ex = new MediaExtractor();
        MediaMuxer muxer = null;
        try {
            ex.setDataSource(videoFile.getAbsolutePath());
            int aIdx = findTrack(ex, "audio/");
            if (aIdx < 0) throw new IOException("Aucune piste audio trouvée dans la vidéo");
            ex.selectTrack(aIdx);

            muxer = new MediaMuxer(outM4a.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxA = muxer.addTrack(ex.getTrackFormat(aIdx));
            muxer.start();
            copyExtractorTrack(ex, muxer, muxA);
            muxer.stop();
        } finally {
            if (muxer != null) {
                try {
                    muxer.release();
                } catch (Exception ignored) {
                }
            }
            try {
                ex.release();
            } catch (Exception ignored) {
            }
        }
    }

    private static int findTrack(MediaExtractor ex, String prefix) {
        for (int i = 0; i < ex.getTrackCount(); i++) {
            MediaFormat f = ex.getTrackFormat(i);
            String m = f.getString(MediaFormat.KEY_MIME);
            if (m != null && m.startsWith(prefix)) return i;
        }
        return -1;
    }

    private static void copyExtractorTrack(MediaExtractor ex, MediaMuxer muxer, int muxTrackIdx) {
        ByteBuffer buf = ByteBuffer.allocateDirect(512 * 1024);
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        while (true) {
            buf.clear();
            int sz = ex.readSampleData(buf, 0);
            if (sz < 0) break;
            info.offset = 0;
            info.size = sz;
            info.presentationTimeUs = ex.getSampleTime();
            int sampleFlags = ex.getSampleFlags();
            int codecFlags = 0;
            if ((sampleFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                codecFlags |= MediaCodec.BUFFER_FLAG_KEY_FRAME;
            }
            if ((sampleFlags & MediaExtractor.SAMPLE_FLAG_PARTIAL_FRAME) != 0) {
                codecFlags |= MediaCodec.BUFFER_FLAG_PARTIAL_FRAME;
            }
            info.flags = codecFlags;
            buf.limit(sz);
            muxer.writeSampleData(muxTrackIdx, buf, info);
            ex.advance();
        }
    }

    private static String pickBestForHeight(TreeMap<Integer, String> map, int maxH) {
        if (map == null || map.isEmpty()) return null;
        for (Map.Entry<Integer, String> e : map.entrySet()) {
            if (e.getKey() <= maxH) return e.getValue();
        }
        return map.lastEntry().getValue();
    }

    private static int normalizeHeight(int raw) {
        if (raw < 240) return 0;
        if (raw >= 2000) return 2160;
        if (raw >= 1400) return 1440;
        if (raw >= 1000) return 1080;
        if (raw >= 680) return 720;
        if (raw >= 460) return 480;
        return 360;
    }

    private static HttpURLConnection openUrl(String urlStr, String ua, boolean navHeaders) throws IOException {
        String cur = urlStr;
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(cur).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(12000);
            conn.setRequestProperty("User-Agent", ua);
            if (navHeaders) {
                conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
                conn.setRequestProperty("Accept-Language", "fr-FR,fr;q=0.9,en;q=0.8");
                conn.setRequestProperty("Sec-Fetch-Mode", "navigate");
                conn.setRequestProperty("Sec-Fetch-Site", "none");
            }
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) break;
                cur = new URL(new URL(cur), loc).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Trop de redirections");
    }

    private static String fetchCompressedThumbnail(String urlStr) {
        HttpURLConnection conn = null;
        try {
            conn = openUrl(urlStr, CHROME_UA, false);
            if (conn.getResponseCode() != 200) return null;
            byte[] raw = readBytesLimited(conn.getInputStream(), 2_000_000);
            if (raw == null || raw.length == 0) return null;
            Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length);
            if (bmp != null) {
                int w = bmp.getWidth();
                int h = bmp.getHeight();
                int max = Math.max(w, h);
                Bitmap scaled = bmp;
                if (max > 320 && w > 0 && h > 0) {
                    float r = 320f / max;
                    scaled = Bitmap.createScaledBitmap(bmp, Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r)), true);
                }
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                scaled.compress(Bitmap.CompressFormat.JPEG, 76, baos);
                if (scaled != bmp) scaled.recycle();
                bmp.recycle();
                return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private static byte[] readBytesLimited(InputStream is, int maxBytes) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        while ((n = is.read(buf)) > 0) {
            total += n;
            if (total > maxBytes) return null;
            baos.write(buf, 0, n);
        }
        return baos.toByteArray();
    }

    private static String readStreamUtf8(InputStream is) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) > 0) baos.write(buf, 0, n);
        return baos.toString("UTF-8");
    }

    private static String extractFirstJsonUrl(String html, String patternStr) {
        Matcher m = Pattern.compile(patternStr).matcher(html);
        if (!m.find()) return null;
        return m.group(1)
                .replace("\\/", "/")
                .replace("\\u0025", "%")
                .replace("\\u0026", "&")
                .replace("\\u003d", "=")
                .replace("&amp;", "&");
    }

    private static String extractMeta(String html, String prop) {
        Matcher m = Pattern.compile(
                "<meta[^>]+(?:property|name)=[\"']" + Pattern.quote(prop) + "[\"'][^>]+content=[\"']([^\"']+)[\"']",
                Pattern.CASE_INSENSITIVE
        ).matcher(html);
        if (m.find()) return m.group(1);
        Matcher m2 = Pattern.compile(
                "<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property|name)=[\"']" + Pattern.quote(prop) + "[\"']",
                Pattern.CASE_INSENSITIVE
        ).matcher(html);
        return m2.find() ? m2.group(1) : null;
    }

    private static String decodeHtmlEntities(String s) {
        if (s == null) return null;
        Matcher hexM = Pattern.compile("&#x([0-9a-fA-F]+);").matcher(s);
        StringBuffer sb = new StringBuffer();
        while (hexM.find()) {
            try {
                int cp = Integer.parseInt(hexM.group(1), 16);
                hexM.appendReplacement(sb, Matcher.quoteReplacement(new String(Character.toChars(cp))));
            } catch (Exception ignored) {
            }
        }
        hexM.appendTail(sb);
        String out = sb.toString();
        Matcher decM = Pattern.compile("&#(\\d+);").matcher(out);
        StringBuffer sb2 = new StringBuffer();
        while (decM.find()) {
            try {
                int cp = Integer.parseInt(decM.group(1), 10);
                decM.appendReplacement(sb2, Matcher.quoteReplacement(new String(Character.toChars(cp))));
            } catch (Exception ignored) {
            }
        }
        decM.appendTail(sb2);
        return sb2.toString()
                .replace("&amp;", "&")
                .replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&#039;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&nbsp;", " ");
    }

    private static String formatSpeed(double bps) {
        if (bps <= 1024) return null;
        return String.format(Locale.US, "%.2fMo/s", bps / (1024.0 * 1024.0));
    }

    private static String formatEta(long rec, long tot, double bps) {
        if (tot <= rec || bps <= 1024) return null;
        long sec = Math.max(1L, Math.round((tot - rec) / bps));
        return sec + "s";
    }
}
