package com.goatex.music;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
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
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Size;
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

import java.io.BufferedOutputStream;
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
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * GOATEX MUSIC — Native Android Offline Shell
 * Designed & Developed by Hyacinthe Guerdebaye Mouledjim.
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "goatex.local";
    private static final String APP_VERSION = "3.3.2";
    private static final String OTA_MANIFEST_URL =
            "https://github.com/Guerdebaye/goatex-music/releases/download/ota-latest/ota-manifest.json";
    private static final int REQ_AUDIO_PERM = 2001;
    private static final int REQ_PICK_AUDIO = 2002;
    private static final int REQ_NOTIF_PERM = 2003;
    private static final String DB_FILE_NAME = "goatex-music-db.json";
    private static final String OTA_DIR_NAME = "ota-www";
    private static final String OTA_META_NAME = "ota-meta.json";
    private static final String OTA_PENDING_DIR_NAME = "ota-pending";
    private static final String OTA_PENDING_META_NAME = "ota-pending-meta.json";
    private static final String OTA_NOTIF_CHANNEL_ID = "goatex_updates_channel";
    private static final int OTA_NOTIF_ID = 4202;

    private FrameLayout rootContainer;
    private WebView webView;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final ExecutorService thumbPool = Executors.newFixedThreadPool(4);
    private final ExecutorService dbWriteExecutor = Executors.newSingleThreadExecutor();
    private final MediaDownloaderEngine downloaderEngine = new MediaDownloaderEngine();
    private final Object dbWriteLock = new Object();
    private volatile String pendingDbJson = null;
    private final Map<String, String> uriToFilePathCache = new ConcurrentHashMap<>();
    private final AtomicBoolean otaCheckInFlight = new AtomicBoolean(false);
    private volatile String lastUpdateStatusJson = null;
    private volatile boolean notifPermRequested = false;
    private volatile String lastNotifiedOtaVersion = null;
    private volatile String pendingDownloadClickJson = null;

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

        // Safe-area + IME keyboard padding for Android 15+ forced edge-to-edge
        rootContainer.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sys = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.ime()
                );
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

        PlaybackService.setMediaCommandListener(action -> runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__goatexMediaAction && window.__goatexMediaAction("
                                + JSONObject.quote(action) + ");",
                        null
                );
            }
        }));

        // Automatically promote any OTA update downloaded during a previous session
        boolean promoted = promotePendingOta();
        if (promoted) {
            webView.clearCache(true);
        }
        lastUpdateStatusJson = buildUpdateStatusJson("idle", null, null, null, null, null);

        handleLaunchIntent(getIntent(), false);
        webView.loadUrl("https://" + APP_HOST + "/index.html");

        // Silent background OTA check 3.5s after launch (never blocks offline usage)
        new Handler(Looper.getMainLooper()).postDelayed(() -> checkForOtaUpdates(true), 3500);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleLaunchIntent(intent, true);
    }

    private void handleLaunchIntent(Intent intent, boolean dispatchImmediately) {
        if (intent == null) return;
        String sec = intent.getStringExtra(DownloadService.EXTRA_OPEN_SECTION);
        if (!"download".equals(sec)) return;
        try {
            JSONObject payload = new JSONObject();
            String jobId = intent.getStringExtra(DownloadService.EXTRA_JOB_ID);
            if (jobId == null || jobId.isEmpty()) return;
            payload.put("jobId", jobId);
            String trackId = intent.getStringExtra(DownloadService.EXTRA_TRACK_ID);
            if (trackId != null && !trackId.isEmpty()) payload.put("trackId", trackId);
            String outPath = intent.getStringExtra(DownloadService.EXTRA_OUTPUT_PATH);
            if (outPath != null && !outPath.isEmpty()) payload.put("outputPath", outPath);
            payload.put("isVideo", intent.getBooleanExtra(DownloadService.EXTRA_IS_VIDEO, false));

            String json = payload.toString();
            intent.removeExtra(DownloadService.EXTRA_OPEN_SECTION);
            if (dispatchImmediately && webView != null) {
                pendingDownloadClickJson = json;
                final String quoted = JSONObject.quote(json);
                runOnUiThread(() -> {
                    if (webView != null) {
                        webView.evaluateJavascript(
                                "window.__goatexDownloadNotificationClick && window.__goatexDownloadNotificationClick(" + quoted + ");",
                                null
                        );
                    }
                });
            } else {
                pendingDownloadClickJson = json;
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onStop() {
        flushPendingDbSync();
        super.onStop();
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
        PlaybackService.setMediaCommandListener(null);
        if (isFinishing()) {
            try {
                stopService(new Intent(this, PlaybackService.class));
            } catch (Exception ignored) {
            }
        }
        flushPendingDbSync();
        thumbPool.shutdownNow();
        dbWriteExecutor.shutdownNow();
        executor.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void flushPendingDbSync() {
        String json = pendingDbJson;
        if (json == null) return;
        pendingDbJson = null;
        writeDbFileSync(json);
    }

    private boolean writeDbFileSync(String json) {
        synchronized (dbWriteLock) {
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

    private String[] getRequiredMediaPermissions() {
        if (Build.VERSION.SDK_INT >= 33) {
            return new String[]{
                    Manifest.permission.READ_MEDIA_AUDIO,
                    Manifest.permission.READ_MEDIA_VIDEO
            };
        }
        return new String[]{Manifest.permission.READ_EXTERNAL_STORAGE};
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_AUDIO_PERM && pendingScanCallbackId != null) {
            String cbId = pendingScanCallbackId;
            pendingScanCallbackId = null;
            boolean anyGranted = false;
            for (int r : grantResults) {
                if (r == PackageManager.PERMISSION_GRANTED) {
                    anyGranted = true;
                    break;
                }
            }
            if (anyGranted) {
                runMediaStoreScan(cbId);
            } else {
                Toast.makeText(this, "Autorisation média refusée — utilise « Choisir fichiers ».", Toast.LENGTH_LONG).show();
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

            // 1. Scan Audio Library
            if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED) {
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
                String selection = MediaStore.Audio.Media.IS_MUSIC + " != 0 OR "
                        + MediaStore.Audio.Media.DURATION + " >= 500 OR "
                        + MediaStore.Audio.Media.MIME_TYPE + " LIKE 'audio/%'";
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
                        List<Map.Entry<Integer, Uri>> coverJobs = new ArrayList<>();
                        List<JSONObject> audioItems = new ArrayList<>();
                        while (cursor.moveToNext() && count < 1800) {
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

                            JSONObject obj = new JSONObject();
                            obj.put("id", sha1Short(uriStr));
                            obj.put("filePath", uriStr);
                            obj.put("title", title);
                            obj.put("artist", artist);
                            obj.put("album", album);
                            obj.put("duration", durMs / 1000.0);
                            obj.put("format", format);
                            obj.put("fileSize", size);
                            obj.put("addedAt", System.currentTimeMillis() - count);
                            obj.put("isFavorite", false);
                            obj.put("playCount", 0);
                            if (realPath != null && realPath.contains("GOATEX Clips")) {
                                obj.put("isExportedClip", true);
                            }
                            if (count < 180) {
                                coverJobs.add(new java.util.AbstractMap.SimpleEntry<>(audioItems.size(), contentUri));
                            }
                            audioItems.add(obj);
                            count++;
                        }
                        extractCoversParallel(audioItems, coverJobs, false);
                        for (JSONObject item : audioItems) tracks.put(item);
                    }
                } catch (Exception ignored) {
                }
            }

            // 2. Scan Local Video Library (displays both video frames & sound!)
            if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED) {
                Uri videoCol = MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
                String[] vProj = new String[]{
                        MediaStore.Video.Media._ID,
                        MediaStore.Video.Media.TITLE,
                        MediaStore.Video.Media.ARTIST,
                        MediaStore.Video.Media.ALBUM,
                        MediaStore.Video.Media.DURATION,
                        MediaStore.Video.Media.SIZE,
                        MediaStore.Video.Media.MIME_TYPE,
                        MediaStore.Video.Media.DISPLAY_NAME,
                        MediaStore.Video.Media.DATA
                };
                String vSort = MediaStore.Video.Media.DATE_ADDED + " DESC";
                try (Cursor vCur = cr.query(videoCol, vProj, MediaStore.Video.Media.DURATION + " >= 500", null, vSort)) {
                    if (vCur != null) {
                        int idxId = vCur.getColumnIndexOrThrow(MediaStore.Video.Media._ID);
                        int idxTitle = vCur.getColumnIndex(MediaStore.Video.Media.TITLE);
                        int idxArtist = vCur.getColumnIndex(MediaStore.Video.Media.ARTIST);
                        int idxAlbum = vCur.getColumnIndex(MediaStore.Video.Media.ALBUM);
                        int idxDur = vCur.getColumnIndex(MediaStore.Video.Media.DURATION);
                        int idxSize = vCur.getColumnIndex(MediaStore.Video.Media.SIZE);
                        int idxMime = vCur.getColumnIndex(MediaStore.Video.Media.MIME_TYPE);
                        int idxName = vCur.getColumnIndex(MediaStore.Video.Media.DISPLAY_NAME);
                        int idxData = vCur.getColumnIndex(MediaStore.Video.Media.DATA);

                        int vCount = 0;
                        List<Map.Entry<Integer, Uri>> videoCoverJobs = new ArrayList<>();
                        List<JSONObject> videoItems = new ArrayList<>();
                        while (vCur.moveToNext() && vCount < 400) {
                            long id = vCur.getLong(idxId);
                            Uri contentUri = ContentUris.withAppendedId(videoCol, id);
                            String uriStr = contentUri.toString();

                            String displayName = idxName >= 0 ? vCur.getString(idxName) : null;
                            String title = idxTitle >= 0 ? vCur.getString(idxTitle) : null;
                            if (title == null || title.trim().isEmpty()) {
                                title = stripExtension(displayName != null ? displayName : "Vidéo locale");
                            }
                            String artist = idxArtist >= 0 ? vCur.getString(idxArtist) : null;
                            if (artist == null || artist.trim().isEmpty() || "<unknown>".equalsIgnoreCase(artist)) {
                                artist = "Vidéo locale";
                            }
                            String album = idxAlbum >= 0 ? vCur.getString(idxAlbum) : null;
                            if (album == null || album.trim().isEmpty() || "<unknown>".equalsIgnoreCase(album)) {
                                album = "Vidéos GOATEX";
                            }

                            long durMs = idxDur >= 0 ? vCur.getLong(idxDur) : 0;
                            long size = idxSize >= 0 ? vCur.getLong(idxSize) : 0;
                            String mime = idxMime >= 0 ? vCur.getString(idxMime) : "";
                            String realPath = idxData >= 0 ? vCur.getString(idxData) : null;
                            if (realPath != null && !realPath.isEmpty()) {
                                uriToFilePathCache.put(uriStr, realPath);
                            }

                            String format = detectFormat(displayName, mime);

                            JSONObject obj = new JSONObject();
                            obj.put("id", sha1Short(uriStr));
                            obj.put("filePath", uriStr);
                            obj.put("title", title);
                            obj.put("artist", artist);
                            obj.put("album", album);
                            obj.put("duration", durMs / 1000.0);
                            obj.put("format", format);
                            obj.put("fileSize", size);
                            obj.put("addedAt", System.currentTimeMillis() - vCount);
                            obj.put("isFavorite", false);
                            obj.put("isVideo", true);
                            obj.put("playCount", 0);
                            if (vCount < 90) {
                                videoCoverJobs.add(new java.util.AbstractMap.SimpleEntry<>(videoItems.size(), contentUri));
                            }
                            videoItems.add(obj);
                            vCount++;
                        }
                        extractCoversParallel(videoItems, videoCoverJobs, true);
                        for (JSONObject item : videoItems) tracks.put(item);
                    }
                } catch (Exception ignored) {
                }
            }

            sendJsCallback(callbackId, tracks.toString());
        });
    }

    private void extractCoversParallel(
            List<JSONObject> items,
            List<Map.Entry<Integer, Uri>> jobs,
            boolean isVideo
    ) {
        if (jobs.isEmpty()) return;
        List<java.util.concurrent.Future<?>> futures = new ArrayList<>(jobs.size());
        for (Map.Entry<Integer, Uri> job : jobs) {
            futures.add(thumbPool.submit(() -> {
                String dataUrl = extractFastCoverThumbnail(job.getValue(), isVideo);
                if (dataUrl != null) {
                    JSONObject obj = items.get(job.getKey());
                    synchronized (obj) {
                        try {
                            obj.put("coverDataUrl", dataUrl);
                        } catch (Exception ignored) {
                        }
                    }
                }
            }));
        }
        for (java.util.concurrent.Future<?> f : futures) {
            try {
                f.get();
            } catch (Exception ignored) {
            }
        }
    }

    private String extractFastCoverThumbnail(Uri uri, boolean isVideo) {
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                Bitmap thumb = getContentResolver().loadThumbnail(uri, new Size(220, 220), null);
                if (thumb != null) {
                    String dataUrl = compressBitmapToDataUrl(thumb);
                    thumb.recycle();
                    if (dataUrl != null) return dataUrl;
                }
            } catch (Exception ignored) {
            }
        }
        return extractCoverThumbnail(uri, isVideo);
    }

    private JSONObject inspectUriToTrackJson(Uri uri, boolean isExportedClip) {
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            String uriStr = uri.toString();
            String displayName = queryDisplayName(uri);
            long size = queryFileSize(uri);
            if (size <= 0) {
                try (AssetFileDescriptor afd = getContentResolver().openAssetFileDescriptor(uri, "r")) {
                    if (afd != null && afd.getLength() > 0) size = afd.getLength();
                } catch (Exception ignored) {
                }
            }
            String mime = getContentResolver().getType(uri);

            mmr.setDataSource(this, uri);
            String hasVidStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO);
            boolean isVideo = "yes".equalsIgnoreCase(hasVidStr)
                    || (mime != null && mime.startsWith("video/"))
                    || (displayName != null && displayName.toLowerCase(Locale.ROOT).matches(".*\\.(mp4|webm|mkv|mov|m4v|avi)$"));

            String title = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
            if (title == null || title.trim().isEmpty()) {
                title = stripExtension(displayName != null ? displayName : (isVideo ? "Vidéo locale" : "Piste audio"));
            }
            String artist = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
            if (artist == null || artist.trim().isEmpty()) artist = isVideo ? "Vidéo locale" : "Artiste inconnu";
            String album = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
            if (album == null || album.trim().isEmpty()) {
                album = isExportedClip
                        ? "Clips Exportés — GOATEX MUSIC"
                        : isVideo ? "Vidéos GOATEX" : "Bibliothèque locale";
            }

            String durStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            double duration = durStr != null ? Double.parseDouble(durStr) / 1000.0 : 0.0;
            String brStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE);
            int bitrate = brStr != null ? (int) (Long.parseLong(brStr) / 1000L) : 0;

            String coverDataUrl = null;
            byte[] pic = mmr.getEmbeddedPicture();
            if (pic != null && pic.length > 0) {
                coverDataUrl = compressCoverToDataUrl(pic);
            } else if (isVideo) {
                Bitmap frame = mmr.getFrameAtTime(1_500_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                if (frame == null) {
                    frame = mmr.getFrameAtTime(0L);
                }
                if (frame != null) {
                    coverDataUrl = compressBitmapToDataUrl(frame);
                    frame.recycle();
                }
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
            if (isVideo) obj.put("isVideo", true);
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

    private String extractCoverThumbnail(Uri uri, boolean isVideo) {
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(this, uri);
            byte[] pic = mmr.getEmbeddedPicture();
            if (pic != null && pic.length > 0) {
                return compressCoverToDataUrl(pic);
            }
            if (isVideo) {
                Bitmap frame = mmr.getFrameAtTime(1_500_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                if (frame == null) frame = mmr.getFrameAtTime(0L);
                if (frame != null) {
                    String dataUrl = compressBitmapToDataUrl(frame);
                    frame.recycle();
                    return dataUrl;
                }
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

    private String compressBitmapToDataUrl(Bitmap bmp) {
        try {
            int w = bmp.getWidth();
            int h = bmp.getHeight();
            int maxDim = Math.max(w, h);
            Bitmap scaled = bmp;
            if (maxDim > 320 && w > 0 && h > 0) {
                float r = 320f / maxDim;
                scaled = Bitmap.createScaledBitmap(bmp, Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r)), true);
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            scaled.compress(Bitmap.CompressFormat.JPEG, 76, baos);
            if (scaled != bmp) scaled.recycle();
            return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    private String compressCoverToDataUrl(byte[] rawBytes) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, bounds);
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            int sample = 1;
            while (maxDim / sample > 192) sample *= 2;

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, opts);
            if (bmp == null) return null;

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 72, baos);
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
        if (low.endsWith(".m4a")) return "audio/mp4";
        if (low.endsWith(".mp4") || low.endsWith(".m4v") || low.endsWith(".mov")) return "video/mp4";
        if (low.endsWith(".aac")) return "audio/aac";
        if (low.endsWith(".opus")) return "audio/opus";
        if (low.endsWith(".webm")) return "video/webm";
        if (low.endsWith(".mkv")) return "video/x-matroska";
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
            flushPendingDbSync();
            synchronized (dbWriteLock) {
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
        }

        @JavascriptInterface
        public boolean saveData(String json) {
            if (json == null) return false;
            pendingDbJson = json;
            dbWriteExecutor.execute(() -> {
                String snapshot = pendingDbJson;
                if (snapshot == null) return;
                pendingDbJson = null;
                writeDbFileSync(snapshot);
            });
            return true;
        }

        @JavascriptInterface
        public String getDefaultExportDir() {
            return "Music/GOATEX Clips";
        }

        @JavascriptInterface
        public void scanDeviceAudio(String callbackId) {
            String[] perms = getRequiredMediaPermissions();
            boolean anyGranted = false;
            List<String> toRequest = new ArrayList<>();
            for (String p : perms) {
                if (checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) {
                    anyGranted = true;
                } else {
                    toRequest.add(p);
                }
            }
            if (toRequest.isEmpty() || anyGranted && Build.VERSION.SDK_INT < 33) {
                runMediaStoreScan(callbackId);
            } else if (!toRequest.isEmpty()) {
                pendingScanCallbackId = callbackId;
                runOnUiThread(() -> requestPermissions(toRequest.toArray(new String[0]), REQ_AUDIO_PERM));
            } else {
                runMediaStoreScan(callbackId);
            }
        }

        @JavascriptInterface
        public void pickAudioFiles(String callbackId) {
            pendingPickCallbackId = callbackId;
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "video/*"});
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                startActivityForResult(intent, REQ_PICK_AUDIO);
            });
        }

        @JavascriptInterface
        public void extractWaveformPeaks(String filePath, int buckets, String callbackId) {
            executor.execute(() -> {
                String res = extractWaveformNative(filePath, buckets);
                sendJsCallback(callbackId, res != null ? res : "null");
            });
        }

        @JavascriptInterface
        public void exportAudioClipNative(
                String sourceUriStr,
                String fileName,
                String title,
                double startSec,
                double endSec,
                double fadeInSec,
                double fadeOutSec,
                boolean bakeSpeed,
                double speed,
                String callbackId
        ) {
            executor.execute(() -> {
                String json = exportAudioCutNative(
                        sourceUriStr,
                        fileName,
                        title,
                        startSec,
                        endSec,
                        fadeInSec,
                        fadeOutSec,
                        bakeSpeed,
                        speed
                );
                sendJsCallback(callbackId, json);
            });
        }

        @JavascriptInterface
        public void exportVideoClipNative(
                String sourceUriStr,
                String fileName,
                String title,
                double startSec,
                double endSec,
                String callbackId
        ) {
            executor.execute(() -> {
                String json = exportVideoCutNative(sourceUriStr, fileName, title, startSec, endSec);
                sendJsCallback(callbackId, json);
            });
        }

        @JavascriptInterface
        public void updatePlaybackNotification(
                String title,
                String artist,
                String album,
                String coverDataUrl,
                boolean playing
        ) {
            if (playing && Build.VERSION.SDK_INT >= 33 && !notifPermRequested) {
                if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    notifPermRequested = true;
                    runOnUiThread(() -> requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            REQ_NOTIF_PERM
                    ));
                }
            }
            try {
                Intent svc = new Intent(MainActivity.this, PlaybackService.class);
                svc.setAction(PlaybackService.ACTION_UPDATE);
                svc.putExtra(PlaybackService.EXTRA_TITLE, title != null ? title : "GOATEX MUSIC");
                svc.putExtra(PlaybackService.EXTRA_ARTIST, artist != null ? artist : "Lecture hors ligne");
                svc.putExtra(PlaybackService.EXTRA_ALBUM, album != null ? album : "");
                svc.putExtra(PlaybackService.EXTRA_COVER, coverDataUrl != null ? coverDataUrl : "");
                svc.putExtra(PlaybackService.EXTRA_PLAYING, playing);
                startForegroundService(svc);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void stopPlaybackService() {
            try {
                Intent svc = new Intent(MainActivity.this, PlaybackService.class);
                svc.setAction(PlaybackService.ACTION_STOP);
                startService(svc);
            } catch (Exception ignored) {
            }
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
                String realPath = filePath != null ? uriToFilePathCache.get(filePath) : null;
                if (realPath == null && filePath != null) {
                    if (filePath.startsWith("/")) {
                        realPath = filePath;
                    } else if (filePath.startsWith("content://media/")) {
                        try (Cursor c = getContentResolver().query(
                                Uri.parse(filePath),
                                new String[]{MediaStore.Audio.Media.DATA},
                                null,
                                null,
                                null
                        )) {
                            if (c != null && c.moveToFirst()) {
                                int idx = c.getColumnIndex(MediaStore.Audio.Media.DATA);
                                if (idx >= 0) {
                                    realPath = c.getString(idx);
                                    if (realPath != null && !realPath.isEmpty()) {
                                        uriToFilePathCache.put(filePath, realPath);
                                    }
                                }
                            }
                        } catch (Exception ignored) {
                        }
                    }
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

        @JavascriptInterface
        public String getUpdateStatus() {
            if (lastUpdateStatusJson != null) return lastUpdateStatusJson;
            return buildUpdateStatusJson("idle", null, null, null, null, null);
        }

        @JavascriptInterface
        public void checkForUpdates(final boolean silent) {
            checkForOtaUpdates(silent);
        }

        @JavascriptInterface
        public void applyUpdate() {
            executor.execute(() -> {
                promotePendingOta();
                emitUpdateStatus("up-to-date", null, null, null, null, null);
                runOnUiThread(() -> {
                    if (webView != null) {
                        webView.clearCache(true);
                        webView.loadUrl("https://" + APP_HOST + "/index.html");
                    }
                });
            });
        }

        @JavascriptInterface
        public void rollbackOta() {
            executor.execute(() -> {
                clearAllOtaFiles();
                emitUpdateStatus("idle", null, null, null, null, null);
                runOnUiThread(() -> {
                    if (webView != null) {
                        webView.clearCache(true);
                        webView.loadUrl("https://" + APP_HOST + "/index.html");
                    }
                });
            });
        }

        @JavascriptInterface
        public String getDownloaderStatus() {
            try {
                JSONObject o = new JSONObject();
                o.put("supported", true);
                o.put("engineReady", true);
                o.put("engineVersion", "Prêt");
                o.put("defaultDownloadDir", "Download/GOATEX Téléchargements");
                o.put("detail", "Prêt à télécharger");
                return o.toString();
            } catch (Exception e) {
                return "{\"supported\":true,\"engineReady\":true,\"defaultDownloadDir\":\"Download/GOATEX Téléchargements\"}";
            }
        }

        @JavascriptInterface
        public void inspectMediaUrl(final String url, final String callbackId) {
            executor.execute(() -> {
                JSONObject res = downloaderEngine.inspectUrl(url);
                sendJsCallback(callbackId, res.toString());
            });
        }

        @JavascriptInterface
        public void startMediaDownload(final String optionsJson, final String callbackId) {
            if (Build.VERSION.SDK_INT >= 33 && !notifPermRequested) {
                if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    notifPermRequested = true;
                    runOnUiThread(() -> requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            REQ_NOTIF_PERM
                    ));
                }
            }
            executor.execute(() -> {
                String jobId = "dl";
                String url = "";
                String mode = "video";
                String videoQuality = "1080";
                String audioFormat = "m4a";
                String titleHint = "";
                String artistHint = "";
                try {
                    JSONObject opts = new JSONObject(optionsJson);
                    jobId = opts.optString("jobId", jobId);
                    url = opts.optString("url", "");
                    mode = opts.optString("mode", "video");
                    videoQuality = opts.optString("videoQuality", "1080");
                    audioFormat = opts.optString("audioFormat", "m4a");
                    titleHint = opts.optString("title", "");
                    artistHint = opts.optString("artist", "").trim();
                } catch (Exception ignored) {
                }

                final String finalJobId = jobId;
                final String finalTitle = titleHint.isEmpty() ? "Téléchargement GOATEX" : titleHint;
                final String finalArtistHint = artistHint;
                final boolean isVideoMode = "video".equalsIgnoreCase(mode);

                emitDownloadServiceProgress(finalJobId, finalTitle, 2, "Connexion au média…");
                emitDownloadProgressEvent(finalJobId, "preparing", 2, null, null, "Connexion au média…", null, null, null);

                MediaDownloaderEngine.DownloadOutcome outcome = downloaderEngine.executeDownload(
                        finalJobId,
                        optionsJson,
                        getCacheDir(),
                        executor,
                        (status, pct, speed, eta, detail) -> {
                            emitDownloadServiceProgress(finalJobId, finalTitle, pct, detail);
                            emitDownloadProgressEvent(finalJobId, status, pct, speed, eta, detail, null, null, null);
                        }
                );

                if (outcome.canceled) {
                    stopDownloadServiceJob(finalJobId);
                    String evJson = emitDownloadProgressEvent(
                            finalJobId, "canceled", 0, null, null, "Téléchargement annulé.", null, null, null
                    );
                    sendJsCallback(callbackId, evJson);
                    return;
                }

                if (!outcome.success || outcome.tempMediaFile == null || !outcome.tempMediaFile.exists()) {
                    stopDownloadServiceJob(finalJobId);
                    String errMsg = outcome.error != null ? outcome.error : "Téléchargement échoué.";
                    String evJson = emitDownloadProgressEvent(
                            finalJobId, "error", 0, null, null, errMsg, null, null, errMsg
                    );
                    sendJsCallback(callbackId, evJson);
                    return;
                }

                try {
                    String mediaTitle = outcome.title != null && !outcome.title.isEmpty() ? outcome.title : finalTitle;
                    Uri savedUri = saveTempDownloadToPublicStorage(
                            outcome.tempMediaFile,
                            mediaTitle,
                            outcome.ext,
                            outcome.mimeType,
                            isVideoMode
                    );
                    outcome.tempMediaFile.delete();

                    JSONObject track = inspectUriToTrackJson(savedUri, false);
                    if (track != null) {
                        track.put("title", mediaTitle);
                        String chosenArtist = !finalArtistHint.isEmpty()
                                ? finalArtistHint
                                : (outcome.uploader != null ? outcome.uploader : "");
                        if (!chosenArtist.isEmpty()) {
                            track.put("artist", chosenArtist);
                        }
                        track.put(
                                "album",
                                isVideoMode ? "Vidéos Téléchargées — GOATEX" : "Musiques Téléchargées — GOATEX"
                        );
                        if (isVideoMode) track.put("isVideo", true);
                    }
                    String trackId = track != null ? track.optString("id", "") : "";
                    String outUriStr = savedUri.toString();

                    notifyDownloadServiceComplete(finalJobId, mediaTitle, trackId, outUriStr, isVideoMode);
                    String evJson = emitDownloadProgressEvent(
                            finalJobId,
                            "done",
                            100,
                            null,
                            null,
                            "Ajouté à la bibliothèque GOATEX MUSIC",
                            outUriStr,
                            track,
                            null
                    );
                    sendJsCallback(callbackId, evJson);
                } catch (Exception e) {
                    if (outcome.tempMediaFile != null && outcome.tempMediaFile.exists()) {
                        outcome.tempMediaFile.delete();
                    }
                    stopDownloadServiceJob(finalJobId);
                    String err = e.getMessage() != null ? e.getMessage() : "Sauvegarde Android échouée.";
                    String evJson = emitDownloadProgressEvent(
                            finalJobId, "error", 0, null, null, err, null, null, err
                    );
                    sendJsCallback(callbackId, evJson);
                }
            });
        }

        @JavascriptInterface
        public boolean cancelMediaDownload(String jobId) {
            downloaderEngine.cancelJob(jobId);
            return true;
        }

        @JavascriptInterface
        public boolean openDownloadedFile(String filePath) {
            if (filePath == null || filePath.isEmpty()) return false;
            try {
                Uri uri = filePath.startsWith("content://") || filePath.startsWith("file://")
                        ? Uri.parse(filePath)
                        : Uri.fromFile(new File(filePath));
                Intent view = new Intent(Intent.ACTION_VIEW);
                view.setDataAndType(uri, guessAudioMime(filePath, getContentResolver()));
                view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(view);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String consumePendingDownloadClick() {
            String p = pendingDownloadClickJson;
            pendingDownloadClickJson = null;
            return p != null ? p : "";
        }
    }

    private void emitDownloadServiceProgress(String jobId, String title, int pct, String detail) {
        try {
            Intent svc = new Intent(MainActivity.this, DownloadService.class);
            svc.setAction(DownloadService.ACTION_START_OR_PROGRESS);
            svc.putExtra(DownloadService.EXTRA_JOB_ID, jobId);
            svc.putExtra(DownloadService.EXTRA_TITLE, title);
            svc.putExtra(DownloadService.EXTRA_PERCENT, pct);
            svc.putExtra(DownloadService.EXTRA_DETAIL, detail != null ? detail : "Téléchargement…");
            startForegroundService(svc);
        } catch (Exception ignored) {
        }
    }

    private void notifyDownloadServiceComplete(
            String jobId,
            String title,
            String trackId,
            String outputPath,
            boolean isVideo
    ) {
        try {
            Intent svc = new Intent(MainActivity.this, DownloadService.class);
            svc.setAction(DownloadService.ACTION_COMPLETE);
            svc.putExtra(DownloadService.EXTRA_JOB_ID, jobId);
            svc.putExtra(DownloadService.EXTRA_TITLE, title);
            svc.putExtra(DownloadService.EXTRA_TRACK_ID, trackId);
            svc.putExtra(DownloadService.EXTRA_OUTPUT_PATH, outputPath);
            svc.putExtra(DownloadService.EXTRA_IS_VIDEO, isVideo);
            startService(svc);
        } catch (Exception ignored) {
        }
    }

    private void stopDownloadServiceJob(String jobId) {
        try {
            Intent svc = new Intent(MainActivity.this, DownloadService.class);
            svc.setAction(DownloadService.ACTION_FINISH_JOB);
            svc.putExtra(DownloadService.EXTRA_JOB_ID, jobId);
            startService(svc);
        } catch (Exception ignored) {
        }
    }

    private String emitDownloadProgressEvent(
            String jobId,
            String status,
            int percent,
            String speed,
            String eta,
            String detail,
            String outputPath,
            JSONObject track,
            String error
    ) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("jobId", jobId);
            ev.put("status", status);
            ev.put("percent", percent);
            if (speed != null) ev.put("speed", speed);
            if (eta != null) ev.put("eta", eta);
            if (detail != null) ev.put("detail", detail);
            if (outputPath != null) ev.put("outputPath", outputPath);
            if (track != null) ev.put("track", track);
            if (error != null) ev.put("error", error);
            final String json = ev.toString();
            final String quoted = JSONObject.quote(json);
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.__goatexDownloadProgress && window.__goatexDownloadProgress(" + quoted + ");",
                            null
                    );
                }
            });
            return json;
        } catch (Exception e) {
            return "{}";
        }
    }

    private Uri saveTempDownloadToPublicStorage(
            File srcFile,
            String title,
            String ext,
            String mimeType,
            boolean isVideo
    ) throws IOException {
        String safeBase = sanitizeFileName(title);
        if (safeBase.length() > 75) safeBase = safeBase.substring(0, 75).trim();
        String safeExt = (ext != null && !ext.isEmpty()) ? ext : (isVideo ? "mp4" : "m4a");
        String displayName = safeBase + "_" + (System.currentTimeMillis() % 100000) + "." + safeExt;

        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Downloads.DISPLAY_NAME, displayName);
            cv.put(MediaStore.Downloads.TITLE, title);
            cv.put(MediaStore.Downloads.MIME_TYPE, mimeType != null ? mimeType : (isVideo ? "video/mp4" : "audio/mp4"));
            cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/GOATEX Téléchargements");
            cv.put(MediaStore.Downloads.IS_PENDING, 1);

            ContentResolver cr = getContentResolver();
            Uri savedUri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (savedUri == null) throw new IOException("Impossible d'enregistrer dans Download/GOATEX Téléchargements");
            try (InputStream is = new FileInputStream(srcFile);
                 OutputStream os = cr.openOutputStream(savedUri)) {
                if (os == null) throw new IOException("Flux de sortie MediaStore nul");
                byte[] buf = new byte[32768];
                int n;
                while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
            }
            cv.clear();
            cv.put(MediaStore.Downloads.IS_PENDING, 0);
            cr.update(savedUri, cv, null, null);
            return savedUri;
        }

        File pubDir = new File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "GOATEX Téléchargements"
        );
        if (!pubDir.exists() && !pubDir.mkdirs()) {
            pubDir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "GOATEX Téléchargements");
            if (!pubDir.exists()) pubDir.mkdirs();
        }
        File outFile = new File(pubDir, displayName);
        try (InputStream is = new FileInputStream(srcFile);
             FileOutputStream fos = new FileOutputStream(outFile)) {
            byte[] buf = new byte[32768];
            int n;
            while ((n = is.read(buf)) > 0) fos.write(buf, 0, n);
        }
        MediaScannerConnection.scanFile(this, new String[]{outFile.getAbsolutePath()}, null, null);
        return Uri.fromFile(outFile);
    }

    // ==================== NATIVE OTA LIVE UPDATER (100% OFFLINE-SAFE) ====================

    private File getOtaDir() {
        return new File(getFilesDir(), OTA_DIR_NAME);
    }

    private File getOtaMetaFile() {
        return new File(getFilesDir(), OTA_META_NAME);
    }

    private File getOtaPendingDir() {
        return new File(getFilesDir(), OTA_PENDING_DIR_NAME);
    }

    private File getOtaPendingMetaFile() {
        return new File(getFilesDir(), OTA_PENDING_META_NAME);
    }

    private JSONObject readMetaFrom(File metaFile, File bundleDir) {
        try {
            if (!metaFile.exists() || !new File(bundleDir, "index.html").exists()) return null;
            String raw = readFileUtf8(metaFile);
            JSONObject obj = new JSONObject(raw);
            String bv = obj.optString("bundleVersion", "");
            String av = obj.optString("appVersion", "");
            if (bv.isEmpty()) return null;
            if (!av.isEmpty() && !APP_VERSION.equals(av)) return null;
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private JSONObject readActiveOtaMeta() {
        JSONObject meta = readMetaFrom(getOtaMetaFile(), getOtaDir());
        if (meta == null && getOtaMetaFile().exists()) {
            deleteRecursive(getOtaDir());
            getOtaMetaFile().delete();
        }
        return meta;
    }

    private JSONObject readPendingOtaMeta() {
        return readMetaFrom(getOtaPendingMetaFile(), getOtaPendingDir());
    }

    private void clearAllOtaFiles() {
        deleteRecursive(getOtaDir());
        getOtaMetaFile().delete();
        deleteRecursive(getOtaPendingDir());
        getOtaPendingMetaFile().delete();
    }

    private synchronized boolean promotePendingOta() {
        JSONObject pending = readPendingOtaMeta();
        if (pending == null) return false;
        try {
            File pendingDir = getOtaPendingDir();
            File targetDir = getOtaDir();
            File backupDir = new File(getFilesDir(), "ota-www-old");
            deleteRecursive(backupDir);
            if (targetDir.exists() && !targetDir.renameTo(backupDir)) {
                deleteRecursive(targetDir);
            }
            if (!pendingDir.renameTo(targetDir)) {
                if (backupDir.exists()) backupDir.renameTo(targetDir);
                return false;
            }
            writeFileUtf8(getOtaMetaFile(), pending.toString());
            getOtaPendingMetaFile().delete();
            deleteRecursive(backupDir);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private String buildUpdateStatusJson(
            String state,
            String kind,
            String availableVersion,
            String notes,
            Integer progress,
            String error,
            boolean justUpdated
    ) {
        try {
            JSONObject active = readActiveOtaMeta();
            JSONObject o = new JSONObject();
            o.put("state", state);
            if (kind != null) o.put("kind", kind);
            o.put("currentAppVersion", APP_VERSION);
            o.put("currentBundleVersion", active != null
                    ? active.optString("bundleVersion", "v" + APP_VERSION)
                    : "v" + APP_VERSION + " (intégré)");
            o.put("otaActive", active != null);
            if (justUpdated) o.put("justUpdated", true);
            if (availableVersion != null) o.put("availableVersion", availableVersion);
            if (notes != null) o.put("notes", notes);
            if (progress != null) o.put("progress", progress);
            if (error != null) o.put("error", error);
            return o.toString();
        } catch (Exception e) {
            return "{\"state\":\"idle\",\"currentAppVersion\":\"" + APP_VERSION + "\",\"currentBundleVersion\":\"v" + APP_VERSION + "\",\"otaActive\":false}";
        }
    }

    private String buildUpdateStatusJson(
            String state,
            String kind,
            String availableVersion,
            String notes,
            Integer progress,
            String error
    ) {
        return buildUpdateStatusJson(state, kind, availableVersion, notes, progress, error, false);
    }

    private void showUpdateReadyNotification(String version, String notes) {
        if (version == null || version.isEmpty() || version.equals(lastNotifiedOtaVersion)) return;
        lastNotifiedOtaVersion = version;
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(
                    OTA_NOTIF_CHANNEL_ID,
                    "Mises à jour GOATEX MUSIC",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            ch.setDescription("Notifications lorsqu'une mise à jour GOATEX MUSIC est prête à appliquer");
            nm.createNotificationChannel(ch);

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(
                    this,
                    10,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String body = (notes != null && !notes.isEmpty())
                    ? notes + " — Ouvre l'app pour appliquer."
                    : "Nouvelle version " + version + " prête à appliquer.";

            Notification notif = new Notification.Builder(this, OTA_NOTIF_CHANNEL_ID)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle("Mise à jour GOATEX MUSIC (" + version + ")")
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build();
            nm.notify(OTA_NOTIF_ID, notif);
        } catch (Exception ignored) {
        }
    }

    private void emitUpdateStatus(
            String state,
            String kind,
            String availableVersion,
            String notes,
            Integer progress,
            String error
    ) {
        emitUpdateStatus(state, kind, availableVersion, notes, progress, error, false);
    }

    private void emitUpdateStatus(
            String state,
            String kind,
            String availableVersion,
            String notes,
            Integer progress,
            String error,
            boolean justUpdated
    ) {
        final String json = buildUpdateStatusJson(state, kind, availableVersion, notes, progress, error, justUpdated);
        lastUpdateStatusJson = json;
        // Silent background updates — no popup notification shown to user
        final String quoted = JSONObject.quote(json);
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__goatexUpdateStatus && window.__goatexUpdateStatus(" + quoted + ");",
                        null
                );
            }
        });
    }

    private static boolean isAllowedOtaUrl(String url) {
        if (url == null) return false;
        return url.startsWith("https://github.com/Guerdebaye/goatex-music/")
                || url.startsWith("https://objects.githubusercontent.com/")
                || url.startsWith("https://release-assets.githubusercontent.com/");
    }

    private static String getSemverCore(String ver) {
        if (ver == null) return "0.0.0";
        return ver.replaceFirst("^v", "").split("\\+")[0].split("-")[0].trim();
    }

    private static int compareSemver(String a, String b) {
        String[] pa = getSemverCore(a).split("\\.");
        String[] pb = getSemverCore(b).split("\\.");
        for (int i = 0; i < 3; i++) {
            int va = i < pa.length ? parseIntSafe(pa[i]) : 0;
            int vb = i < pb.length ? parseIntSafe(pb[i]) : 0;
            if (va != vb) return va - vb;
        }
        return 0;
    }

    private static int parseIntSafe(String s) {
        try {
            return Integer.parseInt(s.replaceAll("[^0-9].*$", ""));
        } catch (Exception e) {
            return 0;
        }
    }

    private static HttpURLConnection openHttpsFollowingRedirects(String urlStr, int connectMs, int readMs) throws IOException {
        String current = urlStr;
        for (int hops = 0; hops < 6; hops++) {
            if (!current.startsWith("https://")) {
                throw new IOException("URL OTA non sécurisée (HTTPS requis)");
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(connectMs);
            conn.setReadTimeout(readMs);
            conn.setRequestProperty("User-Agent", "GOATEX-MUSIC-Android-Updater");
            conn.setRequestProperty("Cache-Control", "no-cache");
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) throw new IOException("Redirection OTA vide");
                current = loc;
                continue;
            }
            return conn;
        }
        throw new IOException("Trop de redirections OTA");
    }

    private void checkForOtaUpdates(final boolean silent) {
        if (!otaCheckInFlight.compareAndSet(false, true)) return;
        executor.execute(() -> {
            HttpURLConnection manifestConn = null;
            HttpURLConnection zipConn = null;
            try {
                if (!silent) {
                    emitUpdateStatus("checking", null, null, null, null, null);
                }

                String manifestUrl = OTA_MANIFEST_URL + "?t=" + System.currentTimeMillis();
                manifestConn = openHttpsFollowingRedirects(manifestUrl, 10000, 12000);
                int status = manifestConn.getResponseCode();
                if (status != 200) {
                    emitUpdateStatus(silent ? "idle" : "up-to-date", null, null, null, null, null);
                    return;
                }

                String manifestRaw = readStreamUtf8(manifestConn.getInputStream());
                manifestConn.disconnect();
                manifestConn = null;

                JSONObject manifest = new JSONObject(manifestRaw);
                String bundleVersion = manifest.optString("bundleVersion", "");
                String minAppVersion = manifest.optString("minAppVersion", "");
                String downloadUrl = manifest.optString("downloadUrl", "");
                String expectedSha = manifest.optString("sha256", "").toLowerCase(Locale.ROOT);
                String notes = manifest.optString("notes", "Nouvelle mise à jour GOATEX MUSIC prête.");

                boolean minOk = minAppVersion.isEmpty() || compareSemver(APP_VERSION, minAppVersion) >= 0;
                boolean notDowngrade = bundleVersion.isEmpty() || compareSemver(bundleVersion, APP_VERSION) >= 0;
                JSONObject activeMeta = readActiveOtaMeta();
                JSONObject pendingMeta = readPendingOtaMeta();
                String installedBundle = activeMeta != null ? activeMeta.optString("bundleVersion", "") : "";

                if (minOk && notDowngrade && pendingMeta != null && bundleVersion.equals(pendingMeta.optString("bundleVersion", ""))) {
                    boolean promoted = promotePendingOta();
                    emitUpdateStatus("up-to-date", "ota", null, null, null, null, promoted);
                    return;
                }

                if (!minOk || !notDowngrade || bundleVersion.isEmpty() || downloadUrl.isEmpty() || expectedSha.isEmpty()
                        || !isAllowedOtaUrl(downloadUrl) || bundleVersion.equals(installedBundle)) {
                    emitUpdateStatus(silent ? "idle" : "up-to-date", null, null, null, null, null);
                    return;
                }

                emitUpdateStatus("downloading", "ota", bundleVersion, notes, 10, null);

                zipConn = openHttpsFollowingRedirects(downloadUrl, 12000, 45000);
                if (zipConn.getResponseCode() != 200) {
                    throw new IOException("Téléchargement OTA échoué (" + zipConn.getResponseCode() + ")");
                }

                long total = zipConn.getContentLengthLong();
                File tmpZip = new File(getCacheDir(), "goatex-ota-download.zip");
                MessageDigest sha = MessageDigest.getInstance("SHA-256");

                try (InputStream is = zipConn.getInputStream();
                     FileOutputStream fos = new FileOutputStream(tmpZip)) {
                    byte[] buf = new byte[16384];
                    long received = 0;
                    int lastPct = 10;
                    int n;
                    while ((n = is.read(buf)) > 0) {
                        fos.write(buf, 0, n);
                        sha.update(buf, 0, n);
                        received += n;
                        if (total > 0) {
                            int pct = Math.min(88, 10 + (int) ((received * 78L) / total));
                            if (pct >= lastPct + 6) {
                                lastPct = pct;
                                emitUpdateStatus("downloading", "ota", bundleVersion, notes, pct, null);
                            }
                        }
                    }
                }
                zipConn.disconnect();
                zipConn = null;

                // Cryptographic SHA-256 verification before extraction
                String actualSha = bytesToHex(sha.digest());
                if (!expectedSha.equals(actualSha)) {
                    tmpZip.delete();
                    throw new IOException("Vérification SHA-256 de la mise à jour échouée.");
                }

                File stagingDir = new File(getFilesDir(), "ota-www-staging");
                deleteRecursive(stagingDir);
                extractZipSafe(tmpZip, stagingDir);
                tmpZip.delete();

                if (!new File(stagingDir, "index.html").exists()) {
                    deleteRecursive(stagingDir);
                    throw new IOException("Archive OTA incomplète (index.html manquant).");
                }

                File pendingDir = getOtaPendingDir();
                deleteRecursive(pendingDir);
                if (!stagingDir.renameTo(pendingDir)) {
                    throw new IOException("Impossible de préparer le dossier de mise à jour.");
                }

                JSONObject newMeta = new JSONObject();
                newMeta.put("bundleVersion", bundleVersion);
                newMeta.put("appVersion", APP_VERSION);
                newMeta.put("installedAt", System.currentTimeMillis());
                newMeta.put("notes", notes);
                writeFileUtf8(getOtaPendingMetaFile(), newMeta.toString());
                boolean promoted = promotePendingOta();

                emitUpdateStatus("up-to-date", "ota", null, null, null, null, promoted);
            } catch (Exception e) {
                if (silent) {
                    emitUpdateStatus("idle", null, null, null, null, null);
                } else {
                    emitUpdateStatus("idle", null, null, null, null, null);
                }
            } finally {
                if (manifestConn != null) manifestConn.disconnect();
                if (zipConn != null) zipConn.disconnect();
                otaCheckInFlight.set(false);
            }
        });
    }

    private static void extractZipSafe(File zipFile, File destDir) throws IOException {
        if (!destDir.exists() && !destDir.mkdirs()) {
            throw new IOException("Impossible de créer le dossier OTA.");
        }
        String canonicalDest = destDir.getCanonicalPath() + File.separator;
        byte[] buf = new byte[16384];
        try (ZipInputStream zis = new ZipInputStream(new FileInputStream(zipFile))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String name = entry.getName().replace('\\', '/');
                if (name.isEmpty() || entry.isDirectory()) {
                    zis.closeEntry();
                    continue;
                }
                File outFile = new File(destDir, name);
                String canonicalOut = outFile.getCanonicalPath();
                if (!canonicalOut.startsWith(canonicalDest)) {
                    throw new IOException("Chemin ZIP non autorisé : " + name);
                }
                File parent = outFile.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    int len;
                    while ((len = zis.read(buf)) > 0) {
                        fos.write(buf, 0, len);
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    private static String readFileUtf8(File file) throws IOException {
        try (FileInputStream fis = new FileInputStream(file)) {
            return readStreamUtf8(fis);
        }
    }

    private static String readStreamUtf8(InputStream is) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) > 0) baos.write(buf, 0, n);
        return baos.toString("UTF-8");
    }

    private static void writeFileUtf8(File file, String content) throws IOException {
        try (FileOutputStream fos = new FileOutputStream(file)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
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

            // Static Web App Bundle: prefer verified OTA bundle (filesDir/ota-www) before APK assets/www/
            try {
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", "*");
                headers.put("Cache-Control", "no-cache");

                JSONObject activeOta = readActiveOtaMeta();
                if (activeOta != null) {
                    File otaRoot = getOtaDir();
                    String rel = path.startsWith("/") ? path.substring(1) : path;
                    File otaFile = new File(otaRoot, rel);
                    String canonicalRoot = otaRoot.getCanonicalPath() + File.separator;
                    if (otaFile.exists() && otaFile.isFile() && otaFile.getCanonicalPath().startsWith(canonicalRoot)) {
                        return new WebResourceResponse(
                                guessAssetMime(rel),
                                "UTF-8",
                                200,
                                "OK",
                                headers,
                                new FileInputStream(otaFile)
                        );
                    }
                }

                String assetPath = "www" + path;
                InputStream is = getAssets().open(assetPath);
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

    // ==================== NATIVE BOUNDED-RAM WAVEFORM & WAV CLIP CUTTER ====================

    private void emitExportProgress(int pct) {
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__goatexExportProgress && window.__goatexExportProgress(" + pct + ");",
                        null
                );
            }
        });
    }

    private void configureExtractorSource(MediaExtractor extractor, String uriStr) throws IOException {
        if (uriStr.startsWith("content://") || uriStr.startsWith("file://")) {
            extractor.setDataSource(this, Uri.parse(uriStr), null);
        } else {
            extractor.setDataSource(uriStr);
        }
    }

    private String extractWaveformNative(String uriStr, int requestedBuckets) {
        if (uriStr == null || uriStr.isEmpty()) return null;
        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        try {
            configureExtractorSource(extractor, uriStr);
            int audioTrackIdx = -1;
            MediaFormat format = null;
            String mime = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat f = extractor.getTrackFormat(i);
                String m = f.getString(MediaFormat.KEY_MIME);
                if (m != null && m.startsWith("audio/")) {
                    audioTrackIdx = i;
                    format = f;
                    mime = m;
                    break;
                }
            }
            if (audioTrackIdx < 0 || format == null || mime == null) return null;

            extractor.selectTrack(audioTrackIdx);
            long durationUs = format.containsKey(MediaFormat.KEY_DURATION)
                    ? format.getLong(MediaFormat.KEY_DURATION) : 0L;
            if (durationUs <= 0L) return null;
            double durationSec = durationUs / 1_000_000.0;

            int buckets = Math.max(120, Math.min(requestedBuckets > 0 ? requestedBuckets : 720, 900));
            double[] peaks = new double[buckets];
            ArrayList<Double> transientList = new ArrayList<>();

            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();

            int sampleRate = format.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                    ? format.getInteger(MediaFormat.KEY_SAMPLE_RATE) : 44100;
            int channels = format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                    ? format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) : 2;
            int pcmEncoding = AudioFormat.ENCODING_PCM_16BIT;
            if (Build.VERSION.SDK_INT >= 24 && format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                pcmEncoding = format.getInteger(MediaFormat.KEY_PCM_ENCODING);
            }

            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean useSeekSampling = durationUs > 10L * 60L * 1_000_000L; // > 10 min

            if (useSeekSampling) {
                int stepBuckets = Math.min(buckets, 420);
                for (int s = 0; s < stepBuckets; s++) {
                    long targetUs = (long) ((s / (double) stepBuckets) * durationUs);
                    extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                    codec.flush();
                    double localMax = 0.0;
                    boolean gotSamples = false;
                    int spins = 0;
                    while (!gotSamples && spins < 32) {
                        spins++;
                        int inIdx = codec.dequeueInputBuffer(5000);
                        if (inIdx >= 0) {
                            ByteBuffer inBuf = codec.getInputBuffer(inIdx);
                            int sz = inBuf != null ? extractor.readSampleData(inBuf, 0) : -1;
                            if (sz < 0) {
                                codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            } else {
                                codec.queueInputBuffer(inIdx, 0, sz, extractor.getSampleTime(), 0);
                                extractor.advance();
                            }
                        }
                        int outIdx = codec.dequeueOutputBuffer(info, 5000);
                        if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                            MediaFormat outFmt = codec.getOutputFormat();
                            if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                                channels = Math.max(1, outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT));
                            }
                            if (Build.VERSION.SDK_INT >= 24 && outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                                pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING);
                            }
                        } else if (outIdx >= 0) {
                            ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                            if (outBuf != null && info.size > 0) {
                                localMax = Math.max(localMax, scanBufferPeak(outBuf, info, channels, pcmEncoding));
                                gotSamples = true;
                            }
                            codec.releaseOutputBuffer(outIdx, false);
                            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                        }
                    }
                    int b0 = (int) Math.floor((s / (double) stepBuckets) * buckets);
                    int b1 = Math.min(buckets, (int) Math.ceil(((s + 1) / (double) stepBuckets) * buckets));
                    for (int b = b0; b < b1; b++) {
                        peaks[b] = Math.max(peaks[b], localMax);
                    }
                }
            } else {
                // Sequential streaming pass (< 1 MB RAM) computing peaks + 25ms energy windows
                int winFrames = Math.max(64, (int) (sampleRate * 0.025));
                int maxWindows = (int) Math.ceil(durationSec / 0.025) + 64;
                float[] energies = new float[Math.min(maxWindows, 40000)];
                int winCount = 0;
                double winSumSq = 0.0;
                int winFrameAcc = 0;
                long totalFramesSeen = 0;
                boolean inputDone = false;
                boolean outputDone = false;
                long deadlineMs = System.currentTimeMillis() + 12000L;

                while (!outputDone && System.currentTimeMillis() < deadlineMs) {
                    if (!inputDone) {
                        int inIdx = codec.dequeueInputBuffer(8000);
                        if (inIdx >= 0) {
                            ByteBuffer inBuf = codec.getInputBuffer(inIdx);
                            int sz = inBuf != null ? extractor.readSampleData(inBuf, 0) : -1;
                            if (sz < 0) {
                                codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                                inputDone = true;
                            } else {
                                codec.queueInputBuffer(inIdx, 0, sz, extractor.getSampleTime(), 0);
                                extractor.advance();
                            }
                        }
                    }
                    int outIdx = codec.dequeueOutputBuffer(info, 8000);
                    if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        MediaFormat outFmt = codec.getOutputFormat();
                        if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                            sampleRate = Math.max(8000, outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE));
                            winFrames = Math.max(64, (int) (sampleRate * 0.025));
                        }
                        if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                            channels = Math.max(1, outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT));
                        }
                        if (Build.VERSION.SDK_INT >= 24 && outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                            pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING);
                        }
                    } else if (outIdx >= 0) {
                        ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                        if (outBuf != null && info.size > 0) {
                            outBuf.position(info.offset);
                            outBuf.limit(info.offset + info.size);
                            outBuf.order(ByteOrder.LITTLE_ENDIAN);
                            boolean isFloat = pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT;
                            int bytesPerSample = isFloat ? 4 : 2;
                            int frameBytes = bytesPerSample * Math.max(1, channels);
                            int frames = info.size / frameBytes;

                            for (int f = 0; f < frames; f += 4) {
                                float sample;
                                if (isFloat) {
                                    sample = outBuf.getFloat(info.offset + f * frameBytes);
                                } else {
                                    sample = outBuf.getShort(info.offset + f * frameBytes) / 32768.0f;
                                }
                                float absS = Math.abs(sample);
                                double timeSec = (totalFramesSeen + f) / (double) sampleRate;
                                int bucket = Math.min(buckets - 1, Math.max(0, (int) ((timeSec / durationSec) * buckets)));
                                if (absS > peaks[bucket]) peaks[bucket] = absS;

                                winSumSq += sample * sample;
                                winFrameAcc += 4;
                                if (winFrameAcc >= winFrames) {
                                    if (winCount < energies.length) {
                                        energies[winCount++] = (float) Math.sqrt(winSumSq / Math.max(1, winFrameAcc / 4));
                                    }
                                    winSumSq = 0.0;
                                    winFrameAcc = 0;
                                }
                            }
                            totalFramesSeen += frames;
                        }
                        codec.releaseOutputBuffer(outIdx, false);
                        if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            outputDone = true;
                        }
                    }
                }

                if (winCount > 6) {
                    float[] flux = new float[winCount];
                    for (int w = 1; w < winCount; w++) {
                        float diff = energies[w] - energies[w - 1];
                        flux[w] = Math.max(0f, diff);
                    }
                    double lastT = -1.0;
                    for (int w = 2; w < winCount - 2; w++) {
                        float avg = 0f;
                        int cnt = 0;
                        int lo = Math.max(0, w - 12);
                        int hi = Math.min(winCount - 1, w + 12);
                        for (int k = lo; k <= hi; k++) {
                            avg += flux[k];
                            cnt++;
                        }
                        avg /= Math.max(1, cnt);
                        float cur = flux[w];
                        double t = (w * winFrames) / (double) sampleRate;
                        if (cur >= flux[w - 1] && cur >= flux[w + 1]
                                && cur > avg * 2.05f && cur > 0.035f && t - lastT >= 0.22) {
                            transientList.add(Math.round(t * 1000.0) / 1000.0);
                            lastT = t;
                        }
                    }
                }
            }

            double maxPeak = 0.001;
            for (double p : peaks) {
                if (p > maxPeak) maxPeak = p;
            }
            JSONArray peaksJson = new JSONArray();
            for (double p : peaks) {
                peaksJson.put(Math.round((p / maxPeak) * 10000.0) / 10000.0);
            }
            JSONArray transientsJson = new JSONArray();
            for (Double t : transientList) {
                transientsJson.put(t);
            }
            JSONObject out = new JSONObject();
            out.put("peaks", peaksJson);
            out.put("transients", transientsJson);
            out.put("duration", durationSec);
            return out.toString();
        } catch (Exception e) {
            return null;
        } finally {
            if (codec != null) {
                try {
                    codec.stop();
                } catch (Exception ignored) {
                }
                try {
                    codec.release();
                } catch (Exception ignored) {
                }
            }
            try {
                extractor.release();
            } catch (Exception ignored) {
            }
        }
    }

    private static double scanBufferPeak(
            ByteBuffer buf,
            MediaCodec.BufferInfo info,
            int channels,
            int pcmEncoding
    ) {
        buf.position(info.offset);
        buf.limit(info.offset + info.size);
        buf.order(ByteOrder.LITTLE_ENDIAN);
        boolean isFloat = pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT;
        int bytesPerSample = isFloat ? 4 : 2;
        int frameBytes = bytesPerSample * Math.max(1, channels);
        int frames = info.size / frameBytes;
        double max = 0.0;
        for (int f = 0; f < frames; f += 4) {
            double s = isFloat
                    ? Math.abs(buf.getFloat(info.offset + f * frameBytes))
                    : Math.abs(buf.getShort(info.offset + f * frameBytes) / 32768.0);
            if (s > max) max = s;
        }
        return max;
    }

    private String exportAudioCutNative(
            String sourceUriStr,
            String fileName,
            String title,
            double startSec,
            double endSec,
            double fadeInSec,
            double fadeOutSec,
            boolean bakeSpeed,
            double speed
    ) {
        JSONObject res = new JSONObject();
        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        File tmpPcm = new File(getCacheDir(), "goatex_cut_" + System.currentTimeMillis() + ".pcm");

        try {
            emitExportProgress(5);
            configureExtractorSource(extractor, sourceUriStr);
            int audioTrackIdx = -1;
            MediaFormat format = null;
            String mime = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat f = extractor.getTrackFormat(i);
                String m = f.getString(MediaFormat.KEY_MIME);
                if (m != null && m.startsWith("audio/")) {
                    audioTrackIdx = i;
                    format = f;
                    mime = m;
                    break;
                }
            }
            if (audioTrackIdx < 0 || format == null || mime == null) {
                throw new IOException("Piste audio introuvable.");
            }
            extractor.selectTrack(audioTrackIdx);

            double clampedStart = Math.max(0.0, startSec);
            double clampedEnd = Math.max(clampedStart + 0.15, endSec);
            long startUs = (long) (clampedStart * 1_000_000.0);
            long endUs = (long) (clampedEnd * 1_000_000.0);

            int sampleRate = format.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                    ? format.getInteger(MediaFormat.KEY_SAMPLE_RATE) : 44100;
            int srcChannels = format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                    ? Math.max(1, format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)) : 2;
            int channels = Math.min(2, srcChannels);
            int pcmEncoding = AudioFormat.ENCODING_PCM_16BIT;
            if (Build.VERSION.SDK_INT >= 24 && format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                pcmEncoding = format.getInteger(MediaFormat.KEY_PCM_ENCODING);
            }

            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();

            extractor.seekTo(Math.max(0L, startUs - 150_000L), MediaExtractor.SEEK_TO_PREVIOUS_SYNC);

            double rate = bakeSpeed ? Math.max(0.25, Math.min(3.0, speed)) : 1.0;
            boolean applySpeed = Math.abs(rate - 1.0) > 0.005;
            double speedPhase = 0.0;
            long totalOutFrames = 0L;

            try (BufferedOutputStream pcmOut = new BufferedOutputStream(new FileOutputStream(tmpPcm), 32768)) {
                MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
                boolean inputDone = false;
                boolean outputDone = false;
                byte[] frameBytesOut = new byte[4];
                int lastPct = 5;

                while (!outputDone) {
                    if (!inputDone) {
                        int inIdx = codec.dequeueInputBuffer(10000);
                        if (inIdx >= 0) {
                            ByteBuffer inBuf = codec.getInputBuffer(inIdx);
                            int sz = inBuf != null ? extractor.readSampleData(inBuf, 0) : -1;
                            long pts = extractor.getSampleTime();
                            if (sz < 0 || pts > endUs + 200_000L) {
                                codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                                inputDone = true;
                            } else {
                                codec.queueInputBuffer(inIdx, 0, sz, pts, 0);
                                extractor.advance();
                            }
                        }
                    }

                    int outIdx = codec.dequeueOutputBuffer(info, 10000);
                    if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        MediaFormat outFmt = codec.getOutputFormat();
                        if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                            sampleRate = Math.max(8000, outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE));
                        }
                        if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                            srcChannels = Math.max(1, outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT));
                            if (totalOutFrames == 0L) {
                                channels = Math.min(2, srcChannels);
                            }
                        }
                        if (Build.VERSION.SDK_INT >= 24 && outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                            pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING);
                        }
                    } else if (outIdx >= 0) {
                        ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                        if (outBuf != null && info.size > 0) {
                            outBuf.position(info.offset);
                            outBuf.limit(info.offset + info.size);
                            outBuf.order(ByteOrder.LITTLE_ENDIAN);
                            boolean isFloat = pcmEncoding == AudioFormat.ENCODING_PCM_FLOAT;
                            int bps = isFloat ? 4 : 2;
                            int srcFrameBytes = bps * srcChannels;
                            int frames = info.size / srcFrameBytes;
                            double bufDurUs = (frames * 1_000_000.0) / sampleRate;

                            if (info.presentationTimeUs + (long) bufDurUs >= startUs && info.presentationTimeUs <= endUs) {
                                int firstF = 0;
                                if (info.presentationTimeUs < startUs) {
                                    firstF = (int) Math.ceil(((startUs - info.presentationTimeUs) / 1_000_000.0) * sampleRate);
                                }
                                int lastF = frames;
                                if (info.presentationTimeUs + (long) bufDurUs > endUs) {
                                    lastF = Math.min(frames, (int) Math.floor(((endUs - info.presentationTimeUs) / 1_000_000.0) * sampleRate));
                                }

                                if (firstF < lastF) {
                                    if (!applySpeed) {
                                        for (int f = firstF; f < lastF; f++) {
                                            int baseOff = info.offset + f * srcFrameBytes;
                                            for (int c = 0; c < channels; c++) {
                                                int srcChIdx = Math.min(c, srcChannels - 1);
                                                short pcm16 = readSampleAsShort(outBuf, baseOff + srcChIdx * bps, isFloat);
                                                frameBytesOut[c * 2] = (byte) (pcm16 & 0xFF);
                                                frameBytesOut[c * 2 + 1] = (byte) ((pcm16 >> 8) & 0xFF);
                                            }
                                            pcmOut.write(frameBytesOut, 0, channels * 2);
                                            totalOutFrames++;
                                        }
                                    } else {
                                        double pos = firstF + speedPhase;
                                        while (pos < lastF - 1) {
                                            int idx0 = (int) pos;
                                            double frac = pos - idx0;
                                            int off0 = info.offset + idx0 * srcFrameBytes;
                                            int off1 = info.offset + (idx0 + 1) * srcFrameBytes;
                                            for (int c = 0; c < channels; c++) {
                                                int srcChIdx = Math.min(c, srcChannels - 1);
                                                double s0 = readSampleAsShort(outBuf, off0 + srcChIdx * bps, isFloat);
                                                double s1 = readSampleAsShort(outBuf, off1 + srcChIdx * bps, isFloat);
                                                int val = (int) Math.round(s0 + (s1 - s0) * frac);
                                                short pcm16 = (short) Math.max(-32768, Math.min(32767, val));
                                                frameBytesOut[c * 2] = (byte) (pcm16 & 0xFF);
                                                frameBytesOut[c * 2 + 1] = (byte) ((pcm16 >> 8) & 0xFF);
                                            }
                                            pcmOut.write(frameBytesOut, 0, channels * 2);
                                            totalOutFrames++;
                                            pos += rate;
                                        }
                                        speedPhase = pos - lastF;
                                        if (speedPhase < 0) speedPhase = 0;
                                    }
                                }
                            }

                            int pct = 10 + (int) Math.min(65, ((Math.max(0, info.presentationTimeUs - startUs)) * 65.0) / Math.max(1.0, endUs - startUs));
                            if (pct >= lastPct + 6) {
                                lastPct = pct;
                                emitExportProgress(pct);
                            }
                            if (info.presentationTimeUs > endUs) {
                                outputDone = true;
                            }
                        }
                        codec.releaseOutputBuffer(outIdx, false);
                        if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            outputDone = true;
                        }
                    }
                }
            }

            if (totalOutFrames <= 0) {
                throw new IOException("Aucun échantillon audio extrait dans l'intervalle.");
            }
            emitExportProgress(80);

            int blockAlign = channels * 2;
            long dataSize = totalOutFrames * blockAlign;
            double outDurSec = totalOutFrames / (double) sampleRate;
            long fadeInFrames = fadeInSec > 0.01 ? (long) (Math.min(fadeInSec, outDurSec * 0.45) * sampleRate) : 0L;
            long fadeOutFrames = fadeOutSec > 0.01 ? (long) (Math.min(fadeOutSec, outDurSec * 0.45) * sampleRate) : 0L;
            long fadeOutStartFrame = Math.max(0L, totalOutFrames - fadeOutFrames);

            String safeBase = sanitizeFileName(fileName);
            String fullFileName = safeBase + "_" + (System.currentTimeMillis() % 100000) + ".wav";
            Uri savedUri;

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

                try (OutputStream rawOs = cr.openOutputStream(savedUri)) {
                    if (rawOs == null) throw new IOException("Flux de sortie introuvable.");
                    writeWavWithFades(rawOs, tmpPcm, channels, sampleRate, dataSize, totalOutFrames, fadeInFrames, fadeOutFrames, fadeOutStartFrame);
                }
                cv.clear();
                cv.put(MediaStore.Audio.Media.IS_PENDING, 0);
                cr.update(savedUri, cv, null, null);
            } else {
                File dir = new File(getExternalFilesDir(Environment.DIRECTORY_MUSIC), "GOATEX Clips");
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, fullFileName);
                try (OutputStream rawOs = new FileOutputStream(outFile)) {
                    writeWavWithFades(rawOs, tmpPcm, channels, sampleRate, dataSize, totalOutFrames, fadeInFrames, fadeOutFrames, fadeOutStartFrame);
                }
                savedUri = Uri.fromFile(outFile);
            }

            emitExportProgress(98);
            JSONObject track = inspectUriToTrackJson(savedUri, true);
            if (track != null && title != null && !title.trim().isEmpty()) {
                track.put("title", title.trim());
            }
            emitExportProgress(100);

            res.put("success", true);
            res.put("outputPath", savedUri.toString());
            if (track != null) res.put("track", track);
            return res.toString();
        } catch (Exception e) {
            try {
                res.put("success", false);
                res.put("error", e.getMessage() != null ? e.getMessage() : "Échec de découpage natif");
            } catch (Exception ignored) {
            }
            return res.toString();
        } finally {
            if (codec != null) {
                try {
                    codec.stop();
                } catch (Exception ignored) {
                }
                try {
                    codec.release();
                } catch (Exception ignored) {
                }
            }
            try {
                extractor.release();
            } catch (Exception ignored) {
            }
            if (tmpPcm.exists()) tmpPcm.delete();
        }
    }

    private String exportVideoCutNative(
            String sourceUriStr,
            String fileName,
            String title,
            double startSec,
            double endSec
    ) {
        JSONObject res = new JSONObject();
        File tmpMp4 = new File(getCacheDir(), "goatex_vcut_" + System.currentTimeMillis() + ".mp4");
        try {
            emitExportProgress(10);
            long startUs = (long) (Math.max(0.0, startSec) * 1_000_000.0);
            long endUs = (long) (Math.max(startSec + 0.2, endSec) * 1_000_000.0);
            MediaDownloaderEngine.trimUriToMp4(this, sourceUriStr, tmpMp4, startUs, endUs);
            emitExportProgress(78);

            String clipTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : sanitizeFileName(fileName);
            Uri savedUri = saveTempDownloadToPublicStorage(tmpMp4, clipTitle, "mp4", "video/mp4", true);
            tmpMp4.delete();
            emitExportProgress(96);

            JSONObject track = inspectUriToTrackJson(savedUri, true);
            if (track != null) {
                track.put("title", clipTitle);
                track.put("isVideo", true);
                track.put("isExportedClip", true);
                track.put("album", "Clips Exportés — GOATEX MUSIC");
            }
            emitExportProgress(100);
            res.put("success", true);
            res.put("outputPath", savedUri.toString());
            if (track != null) res.put("track", track);
            return res.toString();
        } catch (Exception e) {
            if (tmpMp4.exists()) tmpMp4.delete();
            try {
                res.put("success", false);
                res.put("error", e.getMessage() != null ? e.getMessage() : "Découpage vidéo impossible");
            } catch (Exception ignored) {
            }
            return res.toString();
        }
    }

    private static short readSampleAsShort(ByteBuffer buf, int offset, boolean isFloat) {
        if (isFloat) {
            float f = Math.max(-1.0f, Math.min(1.0f, buf.getFloat(offset)));
            return (short) (f < 0 ? f * 32768.0f : f * 32767.0f);
        }
        return buf.getShort(offset);
    }

    private static void writeWavWithFades(
            OutputStream rawOs,
            File tmpPcm,
            int channels,
            int sampleRate,
            long dataSize,
            long totalFrames,
            long fadeInFrames,
            long fadeOutFrames,
            long fadeOutStartFrame
    ) throws IOException {
        BufferedOutputStream bos = new BufferedOutputStream(rawOs, 32768);
        int blockAlign = channels * 2;
        int byteRate = sampleRate * blockAlign;
        ByteBuffer hdr = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        hdr.put(new byte[]{'R', 'I', 'F', 'F'});
        hdr.putInt((int) (36L + dataSize));
        hdr.put(new byte[]{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '});
        hdr.putInt(16);
        hdr.putShort((short) 1);
        hdr.putShort((short) channels);
        hdr.putInt(sampleRate);
        hdr.putInt(byteRate);
        hdr.putShort((short) blockAlign);
        hdr.putShort((short) 16);
        hdr.put(new byte[]{'d', 'a', 't', 'a'});
        hdr.putInt((int) dataSize);
        bos.write(hdr.array());

        byte[] chunk = new byte[16384 - (16384 % blockAlign)];
        long frameIdx = 0L;
        try (FileInputStream fis = new FileInputStream(tmpPcm)) {
            int n;
            while ((n = fis.read(chunk)) > 0) {
                int valid = n - (n % blockAlign);
                if (fadeInFrames > 0 || fadeOutFrames > 0) {
                    for (int pos = 0; pos < valid; pos += blockAlign) {
                        double gain = 1.0;
                        if (fadeInFrames > 0 && frameIdx < fadeInFrames) {
                            gain *= frameIdx / (double) fadeInFrames;
                        }
                        if (fadeOutFrames > 0 && frameIdx >= fadeOutStartFrame) {
                            double rem = Math.max(0.0, totalFrames - frameIdx);
                            gain *= rem / (double) fadeOutFrames;
                        }
                        if (gain < 0.9999) {
                            for (int c = 0; c < channels; c++) {
                                int lo = chunk[pos + c * 2] & 0xFF;
                                int hi = chunk[pos + c * 2 + 1];
                                short s = (short) ((hi << 8) | lo);
                                short scaled = (short) Math.round(s * gain);
                                chunk[pos + c * 2] = (byte) (scaled & 0xFF);
                                chunk[pos + c * 2 + 1] = (byte) ((scaled >> 8) & 0xFF);
                            }
                        }
                        frameIdx++;
                    }
                }
                bos.write(chunk, 0, valid);
            }
        }
        bos.flush();
    }

    private WebResourceResponse serveLocalAudio(String audioUriStr, Map<String, String> reqHeaders) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "private, max-age=30");

        if (audioUriStr == null || audioUriStr.isEmpty()) {
            return new WebResourceResponse("text/plain", "UTF-8", 400, "Bad Request", headers, new ByteArrayInputStream(new byte[0]));
        }

        AssetFileDescriptor afdToClose = null;
        InputStream rawStream = null;
        try {
            String mime = guessAudioMime(audioUriStr, getContentResolver());
            long totalLength;

            if (audioUriStr.startsWith("content://") || audioUriStr.startsWith("file://")) {
                Uri targetUri = Uri.parse(audioUriStr);
                AssetFileDescriptor afd = getContentResolver().openAssetFileDescriptor(targetUri, "r");
                if (afd == null) throw new IOException("Cannot open URI");
                afdToClose = afd;
                totalLength = afd.getLength();
                if (totalLength < 0) {
                    ParcelFileDescriptor pfd = afd.getParcelFileDescriptor();
                    if (pfd != null) totalLength = pfd.getStatSize();
                }
                if (totalLength < 0) {
                    totalLength = queryFileSize(targetUri);
                }
                rawStream = afd.createInputStream();
                afdToClose = null; // AutoCloseInputStream owns afd now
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
                long start;
                long end;
                if (parts[0].isEmpty() && parts.length > 1 && !parts[1].isEmpty()) {
                    long suffix = Long.parseLong(parts[1]);
                    start = Math.max(0L, totalLength - suffix);
                    end = totalLength - 1L;
                } else {
                    start = parts[0].isEmpty() ? 0L : Long.parseLong(parts[0]);
                    end = (parts.length > 1 && !parts[1].isEmpty())
                            ? Math.min(Long.parseLong(parts[1]), totalLength - 1L)
                            : totalLength - 1L;
                }
                if (start > end || start >= totalLength) {
                    rawStream.close();
                    headers.put("Content-Range", "bytes */" + totalLength);
                    return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", headers, new ByteArrayInputStream(new byte[0]));
                }

                if (start > 0) {
                    if (rawStream instanceof FileInputStream) {
                        ((FileInputStream) rawStream).getChannel().position(start);
                    } else {
                        byte[] skipBuf = new byte[8192];
                        long toSkip = start;
                        while (toSkip > 0) {
                            long skipped = rawStream.skip(toSkip);
                            if (skipped > 0) {
                                toSkip -= skipped;
                            } else {
                                int r = rawStream.read(skipBuf, 0, (int) Math.min(skipBuf.length, toSkip));
                                if (r <= 0) break;
                                toSkip -= r;
                            }
                        }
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
            if (rawStream != null) {
                try {
                    rawStream.close();
                } catch (Exception ignored) {
                }
            }
            if (afdToClose != null) {
                try {
                    afdToClose.close();
                } catch (Exception ignored) {
                }
            }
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
