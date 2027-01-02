package com.goatex.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Foreground DataSync Service keeping GOATEX MUSIC downloads active when switching apps
 * or locking the screen, and posting clickable completion notifications.
 */
public class DownloadService extends Service {

    public static final String CHANNEL_PROGRESS = "goatex_download_progress";
    public static final String CHANNEL_DONE = "goatex_download_done";
    public static final int PROGRESS_NOTIF_ID = 4301;

    public static final String ACTION_START_OR_PROGRESS = "com.goatex.music.DL_PROGRESS";
    public static final String ACTION_COMPLETE = "com.goatex.music.DL_COMPLETE";
    public static final String ACTION_FINISH_JOB = "com.goatex.music.DL_FINISH_JOB";

    public static final String EXTRA_JOB_ID = "jobId";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_PERCENT = "percent";
    public static final String EXTRA_DETAIL = "detail";
    public static final String EXTRA_TRACK_ID = "trackId";
    public static final String EXTRA_OUTPUT_PATH = "outputPath";
    public static final String EXTRA_IS_VIDEO = "isVideo";
    public static final String EXTRA_OPEN_SECTION = "extra_open_section";

    private final Map<String, Integer> activeJobProgress = new ConcurrentHashMap<>();
    private PowerManager.WakeLock wakeLock;
    private String lastTitle = "Téléchargement GOATEX MUSIC";
    private String lastDetail = "En cours…";
    private int lastPct = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "goatex:download");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopForegroundSafely();
            stopSelf();
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        String jobId = intent.getStringExtra(EXTRA_JOB_ID);
        if (jobId == null) jobId = "dl";

        if (ACTION_START_OR_PROGRESS.equals(action)) {
            String title = intent.getStringExtra(EXTRA_TITLE);
            String detail = intent.getStringExtra(EXTRA_DETAIL);
            int pct = Math.max(0, Math.min(100, intent.getIntExtra(EXTRA_PERCENT, 0)));
            activeJobProgress.put(jobId, pct);
            if (title != null && !title.isEmpty()) lastTitle = title;
            if (detail != null && !detail.isEmpty()) lastDetail = detail;
            lastPct = pct;

            acquireWakeLock();
            Notification notif = buildProgressNotification(
                    activeJobProgress.size(),
                    lastTitle,
                    lastDetail,
                    lastPct
            );
            startForegroundCompat(notif);
            return START_NOT_STICKY;
        }

        if (ACTION_COMPLETE.equals(action)) {
            activeJobProgress.remove(jobId);
            String title = intent.getStringExtra(EXTRA_TITLE);
            String trackId = intent.getStringExtra(EXTRA_TRACK_ID);
            String outputPath = intent.getStringExtra(EXTRA_OUTPUT_PATH);
            boolean isVideo = intent.getBooleanExtra(EXTRA_IS_VIDEO, false);

            postDoneNotification(jobId, title, trackId, outputPath, isVideo);

            if (activeJobProgress.isEmpty()) {
                releaseWakeLock();
                stopForegroundSafely();
                stopSelf();
            } else {
                startForegroundCompat(buildProgressNotification(activeJobProgress.size(), lastTitle, lastDetail, lastPct));
            }
            return START_NOT_STICKY;
        }

        if (ACTION_FINISH_JOB.equals(action)) {
            activeJobProgress.remove(jobId);
            if (activeJobProgress.isEmpty()) {
                releaseWakeLock();
                stopForegroundSafely();
                stopSelf();
            }
            return START_NOT_STICKY;
        }

        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildProgressNotification(int count, String title, String detail, int pct) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra(EXTRA_OPEN_SECTION, "download");
        PendingIntent pi = PendingIntent.getActivity(
                this,
                21,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String header = count > 1
                ? "Téléchargement (" + count + " actifs) — " + pct + "%"
                : "Téléchargement — " + pct + "%";

        return new Notification.Builder(this, CHANNEL_PROGRESS)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(header)
                .setContentText(title + " • " + detail)
                .setProgress(100, pct, pct <= 2)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pi)
                .build();
    }

    private void postDoneNotification(
            String jobId,
            String title,
            String trackId,
            String outputPath,
            boolean isVideo
    ) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openIntent.putExtra(EXTRA_OPEN_SECTION, "download");
            openIntent.putExtra(EXTRA_JOB_ID, jobId);
            if (trackId != null) openIntent.putExtra(EXTRA_TRACK_ID, trackId);
            if (outputPath != null) openIntent.putExtra(EXTRA_OUTPUT_PATH, outputPath);
            openIntent.putExtra(EXTRA_IS_VIDEO, isVideo);

            int reqCode = 3000 + ((jobId.hashCode() & 0x7fffffff) % 10000);
            PendingIntent pi = PendingIntent.getActivity(
                    this,
                    reqCode,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String label = isVideo ? "Vidéo téléchargée — GOATEX MUSIC" : "Audio téléchargé — GOATEX MUSIC";
            String body = (title != null && !title.isEmpty() ? title : "Média prêt")
                    + " • Appuie pour voir et lire directement";

            Notification notif = new Notification.Builder(this, CHANNEL_DONE)
                    .setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle(label)
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build();
            nm.notify(reqCode, notif);
        } catch (Exception ignored) {
        }
    }

    private void ensureChannels() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel prog = new NotificationChannel(
                CHANNEL_PROGRESS,
                "Téléchargements en cours",
                NotificationManager.IMPORTANCE_LOW
        );
        prog.setDescription("Progression des téléchargements vidéo & audio GOATEX MUSIC");
        prog.setShowBadge(false);
        nm.createNotificationChannel(prog);

        NotificationChannel done = new NotificationChannel(
                CHANNEL_DONE,
                "Téléchargements terminés",
                NotificationManager.IMPORTANCE_HIGH
        );
        done.setDescription("Notification cliquable lorsqu'une vidéo ou musique est téléchargée");
        nm.createNotificationChannel(done);
    }

    private void startForegroundCompat(Notification notif) {
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(PROGRESS_NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(PROGRESS_NOTIF_ID, notif);
        }
    }

    private void stopForegroundSafely() {
        if (Build.VERSION.SDK_INT >= 24) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(30 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }
}
