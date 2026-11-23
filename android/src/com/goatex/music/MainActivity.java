package com.goatex.music;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * GOATEX MUSIC — Native Android Offline Shell
 * Designed & Developed by Hyacinthe Guerdebaye Mouledjim.
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "goatex.local";
    private static final int REQ_AUDIO_PERM = 2001;
    private static final int REQ_PICK_AUDIO = 2002;
    private static final String DB_FILE_NAME = "goatex-music-db.json";

    private FrameLayout rootContainer;
    private WebView webView;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<String, String> uriToFilePathCache = new HashMap<>();

    private String pendingScanCallbackId = null;
    private String pendingPickCallbackId = null;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(Color.parseColor("#07090D"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#07090D"));
        rootContainer.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // Safe-area padding for Android 15+ forced edge-to-edge (prevents status/nav bar overlap)
        rootContainer.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sys = insets.getInsets(WindowInsets.Type.systemBars());
                v.setPadding(sys.left, sys.top, sys.right, sys.bottom);
            } else {
                v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                );
            }
            return insets;
        });

        setContentView(rootContainer);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new GoatexBridge(), "GoatexAndroid");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new LocalOfflineWebViewClient());

        webView.loadUrl("https://" + APP_HOST + "/index.html");
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){ return window.__goatexHandleBack ? String(window.__goatexHandleBack()) : 'false'; })()",
                    value -> {
                        if (!"\"true\"".equals(value)) {
                            // Keep music playing smoothly in background instead of killing playback
                            moveTaskToBack(true);
                        }
                    }
            );
        } else {
            moveTaskToBack(true);
        }
    }

    @Override
    protected void onDestroy() {
        executor.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void sendJsCallback(final String callbackId, final String jsonPayload) {
        if (callbackId == null || webView == null) return;
        final String quoted = JSONObject.quote(jsonPayload);
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__goatexNativeCallback && window.__goatexNativeCallback("
                                + JSONObject.quote(callbackId) + "," + quoted + ");",
                        null
                );
            }
        });
    }

    private String getRequiredAudioPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            return Manifest.permission.READ_MEDIA_AUDIO;
        }
        return Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_AUDIO_PERM && pendingScanCallbackId != null) {
            String cbId = pendingScanCallbackId;
            pendingScanCallbackId = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                runMediaStoreScan(cbId);
            } else {
                Toast.makeText(this, "Autorisation audio refusée — utilise « Choisir fichiers ».", Toast.LENGTH_LONG).show();
                sendJsCallback(cbId, "[]");
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_AUDIO && pendingPickCallbackId != null) {
            final String cbId = pendingPickCallbackId;
            pendingPickCallbackId = null;
            if (resultCode != RESULT_OK || data == null) {
                sendJsCallback(cbId, "[]");
                return;
            }

            final List<Uri> pickedUris = new ArrayList<>();
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) {
                    Uri u = clip.getItemAt(i).getUri();
                    if (u != null) pickedUris.add(u);
                }
            } else if (data.getData() != null) {
                pickedUris.add(data.getData());
            }

            executor.execute(() -> {
                JSONArray arr = new JSONArray();
                for (Uri uri : pickedUris) {
                    try {
                        getContentResolver().takePersistableUriPermission(
                                uri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION
                        );
                    } catch (Exception ignored) {
                    }
                    JSONObject track = inspectUriToTrackJson(uri, false);
                    if (track != null) arr.put(track);
                }
                sendJsCallback(cbId, arr.toString());
            });
        }
    }

    private void runMediaStoreScan(final String callbackId) {
        executor.execute(() -> {
            JSONArray tracks = new JSONArray();
            ContentResolver cr = getContentResolver();
            Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
            String[] projection = new String[]{
                    MediaStore.Audio.Media._ID,
                    MediaStore.Audio.Media.TITLE,
                    MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM,
                    MediaStore.Audio.Media.DURATION,
                    MediaStore.Audio.Media.SIZE,
                    MediaStore.Audio.Media.MIME_TYPE,
                    MediaStore.Audio.Media.DISPLAY_NAME,
                    MediaStore.Audio.Media.DATA
            };
            String selection = MediaStore.Audio.Media.DURATION + " > 1000";
            String sortOrder = MediaStore.Audio.Media.DATE_ADDED + " DESC";

            try (Cursor cursor = cr.query(collection, projection, selection, null, sortOrder)) {
                if (cursor != null) {
                    int idxId = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                    int idxTitle = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
                    int idxArtist = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
                    int idxAlbum = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
                    int idxDur = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
                    int idxSize = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
                    int idxMime = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
                    int idxName = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
                    int idxData = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);

                    int count = 0;
                    while (cursor.moveToNext() && count < 500) {
                        long id = cursor.getLong(idxId);
                        Uri contentUri = ContentUris.withAppendedId(collection, id);
                        String uriStr = contentUri.toString();

                        String displayName = idxName >= 0 ? cursor.getString(idxName) : null;
                        String title = idxTitle >= 0 ? cursor.getString(idxTitle) : null;
                        if (title == null || title.trim().isEmpty()) {
                            title = stripExtension(displayName != null ? displayName : "Piste audio");
                        }
                        String artist = idxArtist >= 0 ? cursor.getString(idxArtist) : null;
                        if (artist == null || artist.trim().isEmpty() || "<unknown>".equalsIgnoreCase(artist)) {
                            artist = "Artiste inconnu";
                        }
                        String album = idxAlbum >= 0 ? cursor.getString(idxAlbum) : null;
                        if (album == null || album.trim().isEmpty() || "<unknown>".equalsIgnoreCase(album)) {
                            album = "Bibliothèque locale";
                        }

                        long durMs = idxDur >= 0 ? cursor.getLong(idxDur) : 0;
                        long size = idxSize >= 0 ? cursor.getLong(idxSize) : 0;
                        String mime = idxMime >= 0 ? cursor.getString(idxMime) : "";
                        String realPath = idxData >= 0 ? cursor.getString(idxData) : null;
                        if (realPath != null && !realPath.isEmpty()) {
                            uriToFilePathCache.put(uriStr, realPath);
                        }

                        String format = detectFormat(displayName, mime);
                        String coverDataUrl = count < 180 ? extractCoverThumbnail(contentUri) : null;

                        JSONObject obj = new JSONObject();
                        obj.put("id", sha1Short(uriStr));
                        obj.put("filePath", uriStr);
                        obj.put("title", title);
                        obj.put("artist", artist);
                        obj.put("album", album);
                        obj.put("duration", durMs / 1000.0);
                        obj.put("format", format);
                        obj.put("fileSize", size);
                        if (coverDataUrl != null) obj.put("coverDataUrl", coverDataUrl);
                        obj.put("addedAt", System.currentTimeMillis() - count);
                        obj.put("isFavorite", false);
                        obj.put("playCount", 0);
                        if (realPath != null && realPath.contains("GOATEX Clips")) {
                            obj.put("isExportedClip", true);
                        }
                        tracks.put(obj);
                        count++;
                    }
                }
            } catch (Exception ignored) {
            }
            sendJsCallback(callbackId, tracks.toString());
        });
    }

    private JSONObject inspectUriToTrackJson(Uri uri, boolean isExportedClip) {
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            String uriStr = uri.toString();
            String displayName = queryDisplayName(uri);
            long size = queryFileSize(uri);
            String mime = getContentResolver().getType(uri);

            mmr.setDataSource(this, uri);
            String title = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
            if (title == null || title.trim().isEmpty()) {
                title = stripExtension(displayName != null ? displayName : "Piste audio");
            }
            String artist = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
            if (artist == null || artist.trim().isEmpty()) artist = "Artiste inconnu";
            String album = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
            if (album == null || album.trim().isEmpty()) {
                album = isExportedClip ? "Clips Exportés — GOATEX MUSIC" : "Bibliothèque locale";
            }

            String durStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            double duration = durStr != null ? Double.parseDouble(durStr) / 1000.0 : 0.0;
            String brStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE);
            int bitrate = brStr != null ? (int) (Long.parseLong(brStr) / 1000L) : 0;

            String coverDataUrl = null;
            byte[] pic = mmr.getEmbeddedPicture();
            if (pic != null && pic.length > 0) {
                coverDataUrl = compressCoverToDataUrl(pic);
            }

            JSONObject obj = new JSONObject();
            obj.put("id", sha1Short(uriStr));
            obj.put("filePath", uriStr);
            obj.put("title", title);
            obj.put("artist", artist);
            obj.put("album", album);
            obj.put("duration", duration);
            obj.put("format", detectFormat(displayName, mime));
            if (bitrate > 0) obj.put("bitrate", bitrate);
            obj.put("fileSize", size);
            if (coverDataUrl != null) obj.put("coverDataUrl", coverDataUrl);
            obj.put("addedAt", System.currentTimeMillis());
            obj.put("isFavorite", false);
            obj.put("isExportedClip", isExportedClip);
            obj.put("playCount", 0);
            return obj;
        } catch (Exception e) {
            return null;
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }
    }

    private String extractCoverThumbnail(Uri uri) {
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(this, uri);
            byte[] pic = mmr.getEmbeddedPicture();
            if (pic != null && pic.length > 0) {
                return compressCoverToDataUrl(pic);
            }
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }
        return null;
    }

    private String compressCoverToDataUrl(byte[] rawBytes) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, bounds);
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            int sample = 1;
            while (maxDim / sample > 240) sample *= 2;

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, opts);
            if (bmp == null) return null;

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 76, baos);
            bmp.recycle();
            return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    private String queryDisplayName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
        }
        return uri.getLastPathSegment();
    }

    private long queryFileSize(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getLong(0);
        } catch (Exception ignored) {
        }
        return 0;
    }

    private static String stripExtension(String name) {
        if (name == null) return "Audio";
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    private static String detectFormat(String fileName, String mime) {
        if (fileName != null && fileName.contains(".")) {
            String ext = fileName.substring(fileName.lastIndexOf('.') + 1).trim().toUpperCase(Locale.ROOT);
            if (ext.length() >= 2 && ext.length() <= 5) return ext;
        }
        if (mime != null) {
            if (mime.contains("mpeg")) return "MP3";
            if (mime.contains("flac")) return "FLAC";
            if (mime.contains("wav")) return "WAV";
            if (mime.contains("ogg")) return "OGG";
            if (mime.contains("mp4") || mime.contains("m4a")) return "M4A";
            if (mime.contains("aac")) return "AAC";
            if (mime.contains("opus")) return "OPUS";
        }
        return "AUDIO";
    }

    private static String guessAudioMime(String uriStr, ContentResolver cr) {
        try {
            if (uriStr.startsWith("content://")) {
                String t = cr.getType(Uri.parse(uriStr));
                if (t != null && !t.isEmpty()) return t;
            }
        } catch (Exception ignored) {
        }
        String low = uriStr.toLowerCase(Locale.ROOT);
        if (low.endsWith(".mp3")) return "audio/mpeg";
        if (low.endsWith(".wav")) return "audio/wav";
        if (low.endsWith(".flac")) return "audio/flac";
        if (low.endsWith(".ogg") || low.endsWith(".oga")) return "audio/ogg";
        if (low.endsWith(".m4a") || low.endsWith(".mp4")) return "audio/mp4";
        if (low.endsWith(".aac")) return "audio/aac";
        if (low.endsWith(".opus")) return "audio/opus";
        if (low.endsWith(".webm")) return "audio/webm";
        return "audio/mpeg";
    }

    private static String guessAssetMime(String path) {
        String low = path.toLowerCase(Locale.ROOT);
        if (low.endsWith(".html")) return "text/html";
        if (low.endsWith(".js") || low.endsWith(".mjs")) return "application/javascript";
        if (low.endsWith(".css")) return "text/css";
        if (low.endsWith(".json")) return "application/json";
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
        if (low.endsWith(".svg")) return "image/svg+xml";
        if (low.endsWith(".woff2")) return "font/woff2";
        if (low.endsWith(".woff")) return "font/woff";
        if (low.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private static String sha1Short(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8; i++) {
                sb.append(String.format("%02x", digest[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(Math.abs(input.hashCode()));
        }
    }

    private static String sanitizeFileName(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "goatex-clip";
        return raw.replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "_").trim();
    }

    /**
     * Native JavaScript Interface exposed to window.GoatexAndroid
     */
    private final class GoatexBridge {

        @JavascriptInterface
        public String loadData() {
            File db = new File(getFilesDir(), DB_FILE_NAME);
            if (!db.exists()) return "";
            try (FileInputStream fis = new FileInputStream(db);
                 ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = fis.read(buf)) > 0) baos.write(buf, 0, n);
                return baos.toString("UTF-8");
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean saveData(String json) {
            try {
                File tmp = new File(getFilesDir(), DB_FILE_NAME + ".tmp");
                File target = new File(getFilesDir(), DB_FILE_NAME);
                try (FileOutputStream fos = new FileOutputStream(tmp)) {
                    fos.write(json.getBytes(StandardCharsets.UTF_8));
                }
                return tmp.renameTo(target);
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String getDefaultExportDir() {
            return "Music/GOATEX Clips";
        }

        @JavascriptInterface
        public void scanDeviceAudio(String callbackId) {
            String perm = getRequiredAudioPermission();
            if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) {
                runMediaStoreScan(callbackId);
            } else {
                pendingScanCallbackId = callbackId;
                runOnUiThread(() -> requestPermissions(new String[]{perm}, REQ_AUDIO_PERM));
            }
        }

        @JavascriptInterface
        public void pickAudioFiles(String callbackId) {
            pendingPickCallbackId = callbackId;
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("audio/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                startActivityForResult(Intent.createChooser(intent, "Importer audio — GOATEX MUSIC"), REQ_PICK_AUDIO);
            });
        }

        @JavascriptInterface
        public String saveExportedClip(String fileName, String base64Wav, String title) {
            JSONObject res = new JSONObject();
            try {
                byte[] wavBytes = Base64.decode(base64Wav, Base64.DEFAULT);
                String safeBase = sanitizeFileName(fileName);
                String fullFileName = safeBase + "_" + (System.currentTimeMillis() % 100000) + ".wav";

                Uri savedUri = null;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Audio.Media.DISPLAY_NAME, fullFileName);
                    cv.put(MediaStore.Audio.Media.TITLE, title != null && !title.isEmpty() ? title : safeBase);
                    cv.put(MediaStore.Audio.Media.ALBUM, "Clips Exportés — GOATEX MUSIC");
                    cv.put(MediaStore.Audio.Media.MIME_TYPE, "audio/wav");
                    cv.put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/GOATEX Clips");
                    cv.put(MediaStore.Audio.Media.IS_PENDING, 1);

                    ContentResolver cr = getContentResolver();
                    savedUri = cr.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cv);
                    if (savedUri == null) throw new IOException("Insertion MediaStore échouée.");

                    try (OutputStream os = cr.openOutputStream(savedUri)) {
                        if (os == null) throw new IOException("Flux de sortie introuvable.");
                        os.write(wavBytes);
                    }
                    cv.clear();
                    cv.put(MediaStore.Audio.Media.IS_PENDING, 0);
                    cr.update(savedUri, cv, null, null);
                } else {
                    File dir = new File(getExternalFilesDir(Environment.DIRECTORY_MUSIC), "GOATEX Clips");
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, fullFileName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(wavBytes);
                    }
                    savedUri = Uri.fromFile(outFile);
                }

                JSONObject track = inspectUriToTrackJson(savedUri, true);
                if (track != null && title != null && !title.trim().isEmpty()) {
                    track.put("title", title.trim());
                }

                res.put("success", true);
                res.put("outputPath", savedUri.toString());
                if (track != null) res.put("track", track);
                return res.toString();
            } catch (Exception e) {
                try {
                    res.put("success", false);
                    res.put("error", e.getMessage() != null ? e.getMessage() : "Échec de sauvegarde");
                } catch (Exception ignored) {
                }
                return res.toString();
            }
        }

        @JavascriptInterface
        public String getTrackLyrics(String filePath) {
            try {
                String realPath = uriToFilePathCache.get(filePath);
                if (realPath == null && filePath != null && filePath.startsWith("/")) {
                    realPath = filePath;
                }
                if (realPath != null) {
                    File audioFile = new File(realPath);
                    File parent = audioFile.getParentFile();
                    if (parent != null && parent.exists()) {
                        String base = stripExtension(audioFile.getName());
                        File lrc = new File(parent, base + ".lrc");
                        if (lrc.exists() && lrc.canRead()) {
                            return parseLrcFileToJson(lrc);
                        }
                        File txt = new File(parent, base + ".txt");
                        if (txt.exists() && txt.canRead()) {
                            return parsePlainLyricsToJson(txt);
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            return "{\"synced\":false,\"source\":\"none\",\"lines\":[]}";
        }

        @JavascriptInterface
        public void setStatusBarTheme(final boolean isDark) {
            runOnUiThread(() -> {
                Window window = getWindow();
                int bg = isDark ? Color.parseColor("#07090D") : Color.WHITE;
                window.setStatusBarColor(bg);
                window.setNavigationBarColor(bg);
                if (rootContainer != null) rootContainer.setBackgroundColor(bg);
                if (webView != null) webView.setBackgroundColor(bg);
                if (Build.VERSION.SDK_INT >= 30) {
                    WindowInsetsController ctrl = window.getInsetsController();
                    if (ctrl != null) {
                        int lightFlags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        ctrl.setSystemBarsAppearance(isDark ? 0 : lightFlags, lightFlags);
                    }
                } else {
                    View decor = window.getDecorView();
                    int flags = decor.getSystemUiVisibility();
                    if (isDark) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    } else {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    }
                    decor.setSystemUiVisibility(flags);
                }
            });
        }

        @JavascriptInterface
        public void showToast(final String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }
    }

    private static String parseLrcFileToJson(File file) throws Exception {
        Pattern p = Pattern.compile("\\[(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?\\]");
        JSONArray lines = new JSONArray();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            String row;
            while ((row = br.readLine()) != null) {
                Matcher m = p.matcher(row);
                List<Double> times = new ArrayList<>();
                while (m.find()) {
                    int mins = Integer.parseInt(m.group(1));
                    int secs = Integer.parseInt(m.group(2));
                    String fStr = m.group(3);
                    double frac = 0;
                    if (fStr != null) {
                        frac = fStr.length() == 3 ? Double.parseDouble(fStr) / 1000.0 : Double.parseDouble(fStr) / 100.0;
                    }
                    times.add(mins * 60.0 + secs + frac);
                }
                String text = p.matcher(row).replaceAll("").trim();
                if (!text.isEmpty() && !times.isEmpty()) {
                    for (double t : times) {
                        JSONObject o = new JSONObject();
                        o.put("time", t);
                        o.put("text", text);
                        lines.put(o);
                    }
                }
            }
        }
        JSONObject out = new JSONObject();
        out.put("synced", lines.length() > 0);
        out.put("source", "lrc");
        out.put("lines", lines);
        return out.toString();
    }

    private static String parsePlainLyricsToJson(File file) throws Exception {
        JSONArray lines = new JSONArray();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            String row;
            while ((row = br.readLine()) != null) {
                String t = row.trim();
                if (!t.isEmpty()) {
                    JSONObject o = new JSONObject();
                    o.put("text", t);
                    lines.put(o);
                }
            }
        }
        JSONObject out = new JSONObject();
        out.put("synced", false);
        out.put("source", "txt");
        out.put("lines", lines);
        return out.toString();
    }

    /**
     * Offline WebView asset + HTTP 206 byte-range audio streaming interceptor.
     * Blocks all external internet hosts so GOATEX MUSIC remains 100% offline.
     */
    private final class LocalOfflineWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri reqUri = request.getUrl();
            if (reqUri == null || !APP_HOST.equalsIgnoreCase(reqUri.getHost())) {
                return new WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        403,
                        "Offline Only",
                        new HashMap<>(),
                        new ByteArrayInputStream(new byte[0])
                );
            }

            String path = reqUri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                path = "/index.html";
            }

            // Local Audio Range Stream Endpoint: https://goatex.local/audio?uri=...
            if ("/audio".equals(path)) {
                String audioUriParam = reqUri.getQueryParameter("uri");
                return serveLocalAudio(audioUriParam, request.getRequestHeaders());
            }

            // Static Web App Bundle served directly from APK assets/www/
            try {
                String assetPath = "www" + path;
                InputStream is = getAssets().open(assetPath);
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", "*");
                headers.put("Cache-Control", "no-cache");
                return new WebResourceResponse(
                        guessAssetMime(assetPath),
                        "UTF-8",
                        200,
                        "OK",
                        headers,
                        is
                );
            } catch (IOException e) {
                return new WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        404,
                        "Not Found",
                        new HashMap<>(),
                        new ByteArrayInputStream(new byte[0])
                );
            }
        }
    }

    private WebResourceResponse serveLocalAudio(String audioUriStr, Map<String, String> reqHeaders) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache");

        if (audioUriStr == null || audioUriStr.isEmpty()) {
            return new WebResourceResponse("text/plain", "UTF-8", 400, "Bad Request", headers, new ByteArrayInputStream(new byte[0]));
        }

        try {
            String mime = guessAudioMime(audioUriStr, getContentResolver());
            InputStream rawStream;
            long totalLength;

            if (audioUriStr.startsWith("content://") || audioUriStr.startsWith("file://")) {
                Uri targetUri = Uri.parse(audioUriStr);
                AssetFileDescriptor afd = getContentResolver().openAssetFileDescriptor(targetUri, "r");
                if (afd == null) throw new IOException("Cannot open URI");
                totalLength = afd.getLength();
                rawStream = afd.createInputStream();
                if (totalLength < 0) {
                    totalLength = queryFileSize(targetUri);
                }
            } else {
                File f = new File(audioUriStr);
                totalLength = f.length();
                rawStream = new FileInputStream(f);
            }

            String rangeHeader = null;
            if (reqHeaders != null) {
                for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
                    if ("range".equalsIgnoreCase(e.getKey())) {
                        rangeHeader = e.getValue();
                        break;
                    }
                }
            }

            if (rangeHeader != null && totalLength > 0 && rangeHeader.startsWith("bytes=")) {
                String spec = rangeHeader.substring(6).split(",")[0].trim();
                String[] parts = spec.split("-", -1);
                long start = parts[0].isEmpty() ? 0 : Long.parseLong(parts[0]);
                long end = (parts.length > 1 && !parts[1].isEmpty())
                        ? Math.min(Long.parseLong(parts[1]), totalLength - 1)
                        : totalLength - 1;
                if (start > end || start >= totalLength) {
                    rawStream.close();
                    headers.put("Content-Range", "bytes */" + totalLength);
                    return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", headers, new ByteArrayInputStream(new byte[0]));
                }

                long toSkip = start;
                while (toSkip > 0) {
                    long skipped = rawStream.skip(toSkip);
                    if (skipped <= 0) {
                        if (rawStream.read() == -1) break;
                        toSkip--;
                    } else {
                        toSkip -= skipped;
                    }
                }

                long chunkLen = end - start + 1;
                headers.put("Content-Range", "bytes " + start + "-" + end + "/" + totalLength);
                headers.put("Content-Length", String.valueOf(chunkLen));
                return new WebResourceResponse(
                        mime,
                        null,
                        206,
                        "Partial Content",
                        headers,
                        new BoundedInputStream(rawStream, chunkLen)
                );
            }

            if (totalLength > 0) {
                headers.put("Content-Length", String.valueOf(totalLength));
            }
            return new WebResourceResponse(mime, null, 200, "OK", headers, rawStream);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Audio Not Found", headers, new ByteArrayInputStream(new byte[0]));
        }
    }

    private static final class BoundedInputStream extends InputStream {
        private final InputStream in;
        private long remaining;

        BoundedInputStream(InputStream in, long limit) {
            this.in = in;
            this.remaining = limit;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) return -1;
            int b = in.read();
            if (b >= 0) remaining--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) return -1;
            int toRead = (int) Math.min(len, remaining);
            int n = in.read(b, off, toRead);
            if (n > 0) remaining -= n;
            return n;
        }

        @Override
        public void close() throws IOException {
            in.close();
        }
    }
}
