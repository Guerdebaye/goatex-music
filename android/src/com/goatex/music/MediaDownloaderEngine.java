package com.goatex.music;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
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
import java.nio.ByteOrder;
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
 * Pure Android native media inspector, downloader, and interval trimmer
 * (YouTube, TikTok, Facebook, direct media links) using hardware MediaExtractor & MediaMuxer.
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
        TreeMap<Integer, String> adaptiveVideoByHeight = new TreeMap<>(Collections.reverseOrder());
        String adaptiveAudioUrl;
        TreeMap<Integer, String> muxedVideoByHeight = new TreeMap<>(Collections.reverseOrder());
        TreeMap<Integer, Long> formatSizeByHeight = new TreeMap<>();
        long audioEstimatedBytes = 0L;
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
                out.put("error", "Impossible d’analyser ce lien pour le moment.");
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
                out.put("error", e.getMessage() != null ? e.getMessage() : "Impossible d’analyser ce lien.");
            } catch (Exception ignored) {
            }
            return out;
        }
    }

    DownloadOutcome executeDownload(
            String jobId,
            String optionsJson,
            File workDir,
            ExecutorService pool,
            ProgressListener listener
    ) {
        DownloadOutcome outcome = new DownloadOutcome();
        AtomicBoolean cancelFlag = new AtomicBoolean(false);
        canceledJobs.put(jobId, cancelFlag);

        try {
            JSONObject opts = new JSONObject(optionsJson);
            String rawUrl = opts.optString("url", "");
            String mode = opts.optString("mode", "video");
            String videoQuality = opts.optString("videoQuality", "1080");
            String hintTitle = opts.optString("title", "");
            boolean trimEnabled = opts.optBoolean("trimEnabled", false);
            double trimStartSec = Math.max(0.0, opts.optDouble("trimStartSec", 0.0));
            double trimEndSec = opts.optDouble("trimEndSec", 0.0);
            boolean trimActive = trimEnabled && Double.isFinite(trimEndSec) && trimEndSec > trimStartSec + 0.5;
            long startUs = (long) (trimStartSec * 1_000_000.0);
            long endUs = (long) (trimEndSec * 1_000_000.0);

            String validUrl = extractValidHttpUrl(rawUrl);
            if (validUrl == null) {
                outcome.error = "Lien invalide.";
                return outcome;
            }

            listener.onProgress("preparing", 2, null, null, "Connexion au média…");

            ResolvedStream stream = inspectCache.get(validUrl);
            if (stream == null || stream.expiresAt <= System.currentTimeMillis()) {
                stream = resolveUrl(validUrl);
                if (stream != null) {
                    stream.expiresAt = System.currentTimeMillis() + 15 * 60_000L;
                    inspectCache.put(validUrl, stream);
                }
            }
            if (stream == null) {
                outcome.error = "Lien non reconnu ou contenu protégé.";
                return outcome;
            }

            String finalTitle = !hintTitle.trim().isEmpty() ? hintTitle.trim() : stream.title;
            outcome.title = finalTitle;
            outcome.uploader = stream.uploader;
            String ua = stream.requestUserAgent != null ? stream.requestUserAgent : CHROME_UA;
            boolean isAudioOnly = "audio".equalsIgnoreCase(mode);

            if (isAudioOnly) {
                String aUrl = stream.directAudioUrl != null ? stream.directAudioUrl : stream.adaptiveAudioUrl;
                if (aUrl != null) {
                    String ext = stream.directAudioUrl != null ? stream.audioExtension : "m4a";
                    File rawAudio = new File(workDir, "dl_aud_" + jobId + "." + ext);
                    downloadSingleToFile(aUrl, rawAudio, ua, cancelFlag, (rec, tot, bps) -> {
                        int pct = tot > 0 ? Math.min(92, Math.max(5, (int) ((rec * 88L) / tot) + 4)) : 45;
                        listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Téléchargement audio…");
                    });
                    if (cancelFlag.get()) {
                        outcome.canceled = true;
                        rawAudio.delete();
                        return outcome;
                    }

                    if (trimActive) {
                        listener.onProgress("processing", 94, null, null, "Découpage du passage audio…");
                        File trimmedM4a = new File(workDir, "dl_trim_aud_" + jobId + ".m4a");
                        if ("m4a".equals(ext) || "mp4".equals(ext)) {
                            trimMediaFile(rawAudio, trimmedM4a, startUs, endUs, false);
                        } else {
                            transcodeAudioRangeToM4a(rawAudio, trimmedM4a, startUs, endUs);
                        }
                        rawAudio.delete();
                        outcome.success = true;
                        outcome.tempMediaFile = trimmedM4a;
                        outcome.ext = "m4a";
                        outcome.mimeType = "audio/mp4";
                        return outcome;
                    }

                    outcome.success = true;
                    outcome.tempMediaFile = rawAudio;
                    outcome.ext = ext;
                    outcome.mimeType = "mp3".equals(ext) ? "audio/mpeg" : "audio/mp4";
                    return outcome;
                }

                // Video source only -> extract audio track (+ optional trim range) directly to M4A
                String vUrl = stream.directVideoUrl != null ? stream.directVideoUrl
                        : (!stream.muxedVideoByHeight.isEmpty() ? stream.muxedVideoByHeight.firstEntry().getValue() : null);
                if (vUrl == null) {
                    outcome.error = "Audio introuvable pour ce lien.";
                    return outcome;
                }
                File tmpVid = new File(workDir, "dl_src_" + jobId + ".mp4");
                File outM4a = new File(workDir, "dl_ext_" + jobId + ".m4a");
                downloadSingleToFile(vUrl, tmpVid, ua, cancelFlag, (rec, tot, bps) -> {
                    int pct = tot > 0 ? Math.min(86, Math.max(5, (int) ((rec * 82L) / tot) + 4)) : 40;
                    listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Récupération de l’audio…");
                });
                if (cancelFlag.get()) {
                    outcome.canceled = true;
                    tmpVid.delete();
                    return outcome;
                }
                listener.onProgress("processing", 92, null, null,
                        trimActive ? "Découpage du passage audio…" : "Extraction de la musique…");
                trimMediaFile(tmpVid, outM4a, trimActive ? startUs : 0L, trimActive ? endUs : Long.MAX_VALUE, false);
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

            String adaptVidUrl = pickBestForHeight(stream.adaptiveVideoByHeight, maxH);
            File fullVideoFile = null;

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

                    listener.onProgress("processing", 90, null, null, "Assemblage de la vidéo…");
                    muxVideoAndAudio(tmpV, tmpA, muxed);
                    tmpV.delete();
                    tmpA.delete();
                    fullVideoFile = muxed;
                } catch (Exception muxOrNetErr) {
                    tmpV.delete();
                    tmpA.delete();
                    muxed.delete();
                    if (cancelFlag.get()) {
                        outcome.canceled = true;
                        return outcome;
                    }
                    if (stream.muxedVideoByHeight.isEmpty() && stream.directVideoUrl == null) {
                        throw muxOrNetErr;
                    }
                }
            }

            if (fullVideoFile == null) {
                String directVid = pickBestForHeight(stream.muxedVideoByHeight, maxH);
                if (directVid == null) directVid = stream.directVideoUrl;
                if (directVid == null) {
                    outcome.error = "Vidéo introuvable pour ce lien.";
                    return outcome;
                }
                File tmpOut = new File(workDir, "dl_mp4_" + jobId + ".mp4");
                downloadSingleToFile(directVid, tmpOut, ua, cancelFlag, (rec, tot, bps) -> {
                    int pct = tot > 0 ? Math.min(92, Math.max(5, (int) ((rec * 88L) / tot) + 4)) : 45;
                    listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Téléchargement de la vidéo…");
                });
                if (cancelFlag.get()) {
                    outcome.canceled = true;
                    tmpOut.delete();
                    return outcome;
                }
                fullVideoFile = tmpOut;
            }

            if (trimActive) {
                listener.onProgress("processing", 95, null, null, "Découpage du passage vidéo…");
                File trimmedOut = new File(workDir, "dl_trim_" + jobId + ".mp4");
                trimMediaFile(fullVideoFile, trimmedOut, startUs, endUs, true);
                fullVideoFile.delete();
                outcome.tempMediaFile = trimmedOut;
            } else {
                outcome.tempMediaFile = fullVideoFile;
            }

            outcome.success = true;
            outcome.ext = "mp4";
            outcome.mimeType = "video/mp4";
            return outcome;

        } catch (Exception e) {
            if (cancelFlag.get()) {
                outcome.canceled = true;
            } else {
                outcome.error = e.getMessage() != null ? e.getMessage() : "Téléchargement impossible.";
            }
            return outcome;
        } finally {
            canceledJobs.remove(jobId);
        }
    }

    static void trimUriToMp4(Context ctx, String uriStr, File dstMp4, long startUs, long endUs) throws IOException {
        MediaExtractor exV = new MediaExtractor();
        MediaExtractor exA = new MediaExtractor();
        MediaMuxer muxer = null;
        try {
            if (uriStr.startsWith("content://") || uriStr.startsWith("file://")) {
                exV.setDataSource(ctx, Uri.parse(uriStr), null);
                exA.setDataSource(ctx, Uri.parse(uriStr), null);
            } else {
                exV.setDataSource(uriStr);
                exA.setDataSource(uriStr);
            }
            muxTrimmedExtractors(exV, exA, dstMp4, startUs, endUs, true);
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

    static void trimMediaFile(File srcFile, File dstFile, long startUs, long endUs, boolean includeVideo) throws IOException {
        MediaExtractor exV = includeVideo ? new MediaExtractor() : null;
        MediaExtractor exA = new MediaExtractor();
        try {
            if (exV != null) exV.setDataSource(srcFile.getAbsolutePath());
            exA.setDataSource(srcFile.getAbsolutePath());
            muxTrimmedExtractors(exV, exA, dstFile, startUs, endUs, includeVideo);
        } finally {
            if (exV != null) {
                try {
                    exV.release();
                } catch (Exception ignored) {
                }
            }
            try {
                exA.release();
            } catch (Exception ignored) {
            }
        }
    }

    private static void muxTrimmedExtractors(
            MediaExtractor exV,
            MediaExtractor exA,
            File dstFile,
            long startUs,
            long endUs,
            boolean includeVideo
    ) throws IOException {
        MediaMuxer muxer = null;
        try {
            int vIdx = (includeVideo && exV != null) ? findTrack(exV, "video/") : -1;
            int aIdx = findTrack(exA, "audio/");
            if (vIdx < 0 && aIdx < 0) throw new IOException("Aucune piste lisible trouvée");

            muxer = new MediaMuxer(dstFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxV = vIdx >= 0 ? muxer.addTrack(exV.getTrackFormat(vIdx)) : -1;
            int muxA = aIdx >= 0 ? muxer.addTrack(exA.getTrackFormat(aIdx)) : -1;
            muxer.start();

            long actualStartUs = Math.max(0L, startUs);
            if (vIdx >= 0 && exV != null) {
                exV.selectTrack(vIdx);
                if (actualStartUs > 0) exV.seekTo(actualStartUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                long sampleTs = exV.getSampleTime();
                if (sampleTs >= 0 && sampleTs < actualStartUs) actualStartUs = sampleTs;
            }
            if (aIdx >= 0) {
                exA.selectTrack(aIdx);
                if (actualStartUs > 0) exA.seekTo(actualStartUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
            }

            if (vIdx >= 0 && exV != null) {
                copyExtractorTrackRange(exV, muxer, muxV, actualStartUs, endUs);
            }
            if (aIdx >= 0) {
                copyExtractorTrackRange(exA, muxer, muxA, actualStartUs, endUs);
            }
            muxer.stop();
        } finally {
            if (muxer != null) {
                try {
                    muxer.release();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private static void copyExtractorTrackRange(
            MediaExtractor ex,
            MediaMuxer muxer,
            int muxTrackIdx,
            long baseUs,
            long endUs
    ) {
        ByteBuffer buf = ByteBuffer.allocateDirect(512 * 1024);
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long lastPts = -1L;
        while (true) {
            buf.clear();
            int sz = ex.readSampleData(buf, 0);
            if (sz < 0) break;
            long sampleUs = ex.getSampleTime();
            if (endUs < Long.MAX_VALUE && sampleUs > endUs) break;

            long pts = Math.max(0L, sampleUs - baseUs);
            if (pts <= lastPts) pts = lastPts + 1L;
            lastPts = pts;

            info.offset = 0;
            info.size = sz;
            info.presentationTimeUs = pts;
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

    private static void transcodeAudioRangeToM4a(File srcFile, File dstM4a, long startUs, long endUs) throws IOException {
        MediaExtractor ex = new MediaExtractor();
        MediaCodec dec = null;
        MediaCodec enc = null;
        MediaMuxer muxer = null;
        try {
            ex.setDataSource(srcFile.getAbsolutePath());
            int aIdx = findTrack(ex, "audio/");
            if (aIdx < 0) throw new IOException("Audio introuvable");
            ex.selectTrack(aIdx);
            MediaFormat inFmt = ex.getTrackFormat(aIdx);
            String inMime = inFmt.getString(MediaFormat.KEY_MIME);
            if (inMime == null) throw new IOException("Format audio inconnu");

            if ("audio/mp4a-latm".equalsIgnoreCase(inMime)) {
                ex.release();
                ex = null;
                trimMediaFile(srcFile, dstM4a, startUs, endUs, false);
                return;
            }

            if (startUs > 0) ex.seekTo(Math.max(0L, startUs - 100_000L), MediaExtractor.SEEK_TO_PREVIOUS_SYNC);

            int sampleRate = inFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE) ? inFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE) : 44100;
            int channels = Math.min(2, inFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT) ? Math.max(1, inFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)) : 2);
            int pcmEncoding = AudioFormat.ENCODING_PCM_16BIT;

            dec = MediaCodec.createDecoderByType(inMime);
            dec.configure(inFmt, null, null, 0);
            dec.start();

            MediaFormat encFmt = MediaFormat.createAudioFormat("audio/mp4a-latm", sampleRate, channels);
            encFmt.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            encFmt.setInteger(MediaFormat.KEY_BIT_RATE, 192_000);
            enc = MediaCodec.createEncoderByType("audio/mp4a-latm");
            enc.configure(encFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            enc.start();

            muxer = new MediaMuxer(dstM4a.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxTrack = -1;
            boolean muxStarted = false;

            MediaCodec.BufferInfo decInfo = new MediaCodec.BufferInfo();
            MediaCodec.BufferInfo encInfo = new MediaCodec.BufferInfo();
            boolean exDone = false;
            boolean decDone = false;
            boolean encDone = false;
            long lastEncPts = 0L;
            long pcmSampleCount = 0L;

            while (!encDone) {
                if (!exDone) {
                    int inIdx = dec.dequeueInputBuffer(5000);
                    if (inIdx >= 0) {
                        ByteBuffer inBuf = dec.getInputBuffer(inIdx);
                        int sz = inBuf != null ? ex.readSampleData(inBuf, 0) : -1;
                        long pts = ex.getSampleTime();
                        if (sz < 0 || pts > endUs + 50_000L) {
                            dec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            exDone = true;
                        } else {
                            dec.queueInputBuffer(inIdx, 0, sz, pts, 0);
                            ex.advance();
                        }
                    }
                }

                if (!decDone) {
                    int decOut = dec.dequeueOutputBuffer(decInfo, 5000);
                    if (decOut == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        MediaFormat of = dec.getOutputFormat();
                        if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) sampleRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                        if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) channels = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    } else if (decOut >= 0) {
                        ByteBuffer pcmBuf = dec.getOutputBuffer(decOut);
                        boolean eos = (decInfo.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                        if (pcmBuf != null && decInfo.size > 0 && decInfo.presentationTimeUs >= startUs && decInfo.presentationTimeUs <= endUs) {
                            pcmBuf.position(decInfo.offset);
                            pcmBuf.limit(decInfo.offset + decInfo.size);
                            while (pcmBuf.hasRemaining()) {
                                int encIn = enc.dequeueInputBuffer(10000);
                                if (encIn >= 0) {
                                    ByteBuffer dst = enc.getInputBuffer(encIn);
                                    if (dst != null) {
                                        dst.clear();
                                        int take = Math.min(dst.remaining(), pcmBuf.remaining());
                                        int oldLim = pcmBuf.limit();
                                        pcmBuf.limit(pcmBuf.position() + take);
                                        dst.put(pcmBuf);
                                        pcmBuf.limit(oldLim);
                                        long ptsUs = (pcmSampleCount * 1_000_000L) / Math.max(1, sampleRate);
                                        pcmSampleCount += take / Math.max(1, channels * 2);
                                        enc.queueInputBuffer(encIn, 0, take, ptsUs, 0);
                                    }
                                }
                            }
                        }
                        dec.releaseOutputBuffer(decOut, false);
                        if (eos) {
                            int encIn = enc.dequeueInputBuffer(10000);
                            if (encIn >= 0) {
                                long ptsUs = (pcmSampleCount * 1_000_000L) / Math.max(1, sampleRate);
                                enc.queueInputBuffer(encIn, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            }
                            decDone = true;
                        }
                    }
                }

                int encOut = enc.dequeueOutputBuffer(encInfo, 5000);
                if (encOut == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    if (!muxStarted) {
                        muxTrack = muxer.addTrack(enc.getOutputFormat());
                        muxer.start();
                        muxStarted = true;
                    }
                } else if (encOut >= 0) {
                    ByteBuffer outBuf = enc.getOutputBuffer(encOut);
                    boolean isCfg = (encInfo.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                    if (!isCfg && muxStarted && outBuf != null && encInfo.size > 0) {
                        outBuf.position(encInfo.offset);
                        outBuf.limit(encInfo.offset + encInfo.size);
                        if (encInfo.presentationTimeUs < lastEncPts) encInfo.presentationTimeUs = lastEncPts + 1L;
                        lastEncPts = encInfo.presentationTimeUs;
                        muxer.writeSampleData(muxTrack, outBuf, encInfo);
                    }
                    enc.releaseOutputBuffer(encOut, false);
                    if ((encInfo.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) encDone = true;
                }
            }
            if (muxStarted) muxer.stop();
        } finally {
            if (muxer != null) try { muxer.release(); } catch (Exception ignored) {}
            if (enc != null) try { enc.stop(); enc.release(); } catch (Exception ignored) {}
            if (dec != null) try { dec.stop(); dec.release(); } catch (Exception ignored) {}
            if (ex != null) try { ex.release(); } catch (Exception ignored) {}
        }
    }

    private ResolvedStream resolveUrl(String validUrl) {
        ResolvedStream r = resolveYouTube(validUrl);
        if (r != null) return r;
        r = resolveTikTok(validUrl);
        if (r != null) return r;
        r = resolveFacebook(validUrl);
        if (r != null) return r;
        return resolveDirectOrOpenGraph(validUrl);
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
            JSONArray adaptive = sd.optJSONArray("adaptiveFormats");
            int bestAudioBr = -1;
            long audioBytes = 0L;
            if (adaptive != null) {
                for (int i = 0; i < adaptive.length(); i++) {
                    JSONObject f = adaptive.optJSONObject(i);
                    if (f == null) continue;
                    String fUrl = f.optString("url", "");
                    String mime = f.optString("mimeType", "");
                    if (fUrl.isEmpty()) continue;

                    if (mime.startsWith("audio/mp4")) {
                        int br = f.optInt("bitrate", 0);
                        int itag = f.optInt("itag", 0);
                        long cl = parseLongSafe(f.optString("contentLength", ""));
                        if (cl <= 0 && rs.duration > 0 && br > 0) cl = Math.round((br * rs.duration) / 8.0);
                        if (itag == 140 || br > bestAudioBr) {
                            bestAudioBr = (itag == 140) ? Integer.MAX_VALUE : br;
                            rs.adaptiveAudioUrl = fUrl;
                            if (cl > 0) audioBytes = cl;
                        }
                    }
                }
                rs.audioEstimatedBytes = audioBytes;

                for (int i = 0; i < adaptive.length(); i++) {
                    JSONObject f = adaptive.optJSONObject(i);
                    if (f == null) continue;
                    String fUrl = f.optString("url", "");
                    String mime = f.optString("mimeType", "");
                    if (fUrl.isEmpty() || !mime.startsWith("video/mp4") || !mime.contains("avc1")) continue;
                    int h = normalizeHeight(f.optInt("height", 0));
                    if (h > 0 && !rs.adaptiveVideoByHeight.containsKey(h)) {
                        rs.adaptiveVideoByHeight.put(h, fUrl);
                        heightSet.add(h);
                        long cl = parseLongSafe(f.optString("contentLength", ""));
                        int br = f.optInt("bitrate", 0);
                        if (cl <= 0 && rs.duration > 0 && br > 0) cl = Math.round((br * rs.duration) / 8.0);
                        if (cl > 0) rs.formatSizeByHeight.put(h, cl + audioBytes);
                    }
                }
            }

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
                        if (!rs.formatSizeByHeight.containsKey(h)) {
                            long cl = parseLongSafe(f.optString("contentLength", ""));
                            if (cl > 0) rs.formatSizeByHeight.put(h, cl);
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

            long hdSz = d.optLong("hd_size", 0L);
            long sdSz = d.optLong("size", 0L);
            if (!hd.isEmpty()) {
                rs.muxedVideoByHeight.put(1080, hd);
                rs.heights.add(1080);
                if (hdSz <= 0) hdSz = fetchContentLength(hd, CHROME_UA);
                if (hdSz > 0) rs.formatSizeByHeight.put(1080, hdSz);
            }
            if (!sd.isEmpty()) {
                rs.muxedVideoByHeight.put(720, sd);
                if (!rs.heights.contains(720)) rs.heights.add(720);
                if (sdSz > 0) rs.formatSizeByHeight.put(720, sdSz);
            }
            if (!music.isEmpty()) {
                rs.directAudioUrl = music;
                rs.audioExtension = "mp3";
                rs.audioEstimatedBytes = fetchContentLength(music, CHROME_UA);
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
            Matcher dm = Pattern.compile("\"playable_duration_in_ms\"\\s*:\\s*(\\d+)").matcher(html);
            double durSec = dm.find() ? Double.parseDouble(dm.group(1)) / 1000.0 : 0.0;

            ResolvedStream rs = new ResolvedStream();
            rs.canonicalUrl = url;
            rs.title = decodeHtmlEntities(title);
            rs.uploader = "Facebook";
            rs.extractor = "Facebook";
            rs.duration = durSec;
            rs.thumbnailUrl = thumb != null ? decodeHtmlEntities(thumb) : null;
            rs.directVideoUrl = hd != null ? hd : sd;
            if (hd != null) {
                rs.muxedVideoByHeight.put(720, hd);
                rs.heights.add(720);
                long sz = fetchContentLength(hd, CHROME_UA);
                if (sz > 0) rs.formatSizeByHeight.put(720, sz);
            }
            if (sd != null) {
                rs.muxedVideoByHeight.put(480, sd);
                rs.heights.add(480);
                long sz = fetchContentLength(sd, CHROME_UA);
                if (sz > 0) rs.formatSizeByHeight.put(480, sz);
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
                long sz = fetchContentLength(url, CHROME_UA);
                if (isAudio) {
                    rs.directAudioUrl = url;
                    rs.audioExtension = low.substring(low.lastIndexOf('.') + 1);
                    rs.audioEstimatedBytes = sz;
                } else {
                    rs.directVideoUrl = url;
                    rs.heights.add(1080);
                    rs.heights.add(720);
                    if (sz > 0) {
                        rs.formatSizeByHeight.put(1080, sz);
                        rs.formatSizeByHeight.put(720, sz);
                    }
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
            long sz = fetchContentLength(rs.directVideoUrl, CHROME_UA);
            if (sz > 0) rs.formatSizeByHeight.put(720, sz);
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
        if (!rs.formatSizeByHeight.isEmpty()) {
            JSONObject szObj = new JSONObject();
            for (Map.Entry<Integer, Long> e : rs.formatSizeByHeight.entrySet()) {
                szObj.put(String.valueOf(e.getKey()), e.getValue());
            }
            o.put("formatSizes", szObj);
        }
        if (rs.audioEstimatedBytes > 0) {
            o.put("audioEstimatedBytes", rs.audioEstimatedBytes);
        }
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
            if (status >= 400) throw new IOException("Connexion impossible (" + status + ")");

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
        int pct = tot > 0 ? Math.min(88, Math.max(5, (int) ((rec * 84L) / tot) + 4)) : 45;
        listener.onProgress("downloading", pct, formatSpeed(bps), formatEta(rec, tot, bps), "Téléchargement en cours…");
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
            if (vIdx < 0 || aIdx < 0) throw new IOException("Pistes vidéo/audio introuvables");

            exV.selectTrack(vIdx);
            exA.selectTrack(aIdx);

            muxer = new MediaMuxer(outMp4.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxV = muxer.addTrack(exV.getTrackFormat(vIdx));
            int muxA = muxer.addTrack(exA.getTrackFormat(aIdx));
            muxer.start();

            copyExtractorTrackRange(exV, muxer, muxV, 0L, Long.MAX_VALUE);
            copyExtractorTrackRange(exA, muxer, muxA, 0L, Long.MAX_VALUE);
            muxer.stop();
        } finally {
            if (muxer != null) try { muxer.release(); } catch (Exception ignored) {}
            try { exV.release(); } catch (Exception ignored) {}
            try { exA.release(); } catch (Exception ignored) {}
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

    private static long parseLongSafe(String s) {
        try {
            return (s == null || s.isEmpty()) ? 0L : Long.parseLong(s);
        } catch (Exception e) {
            return 0L;
        }
    }

    private static long fetchContentLength(String urlStr, String ua) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setRequestMethod("HEAD");
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            conn.setRequestProperty("User-Agent", ua);
            long len = conn.getContentLengthLong();
            return len > 0 ? len : 0L;
        } catch (Exception e) {
            return 0L;
        } finally {
            if (conn != null) conn.disconnect();
        }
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
        return String.format(Locale.US, "%.2f Mo/s", bps / (1024.0 * 1024.0));
    }

    private static String formatEta(long rec, long tot, double bps) {
        if (tot <= rec || bps <= 1024) return null;
        long sec = Math.max(1L, Math.round((tot - rec) / bps));
        return sec + "s";
    }
}
