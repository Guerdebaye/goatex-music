package com.goatex.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;

/**
 * Foreground Media Playback Service for GOATEX MUSIC.
 * Keeps WebView audio & A-B loops active with screen off, shows lockscreen MediaStyle controls,
 * and manages AudioFocus + Partial WakeLock + BecomingNoisy headset disconnect.
 */
public class PlaybackService extends Service {

    public static final String CHANNEL_ID = "goatex_playback_channel";
    public static final int NOTIF_ID = 4201;

    public static final String ACTION_UPDATE = "com.goatex.music.ACTION_UPDATE";
    public static final String ACTION_PLAY = "com.goatex.music.ACTION_PLAY";
    public static final String ACTION_PAUSE = "com.goatex.music.ACTION_PAUSE";
    public static final String ACTION_TOGGLE = "com.goatex.music.ACTION_TOGGLE";
    public static final String ACTION_PREV = "com.goatex.music.ACTION_PREV";
    public static final String ACTION_NEXT = "com.goatex.music.ACTION_NEXT";
    public static final String ACTION_STOP = "com.goatex.music.ACTION_STOP";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_COVER = "cover";
    public static final String EXTRA_PLAYING = "playing";

    public interface MediaCommandListener {
        void onMediaCommand(String action);
    }

    private static volatile MediaCommandListener commandListener;

    public static void setMediaCommandListener(MediaCommandListener listener) {
        commandListener = listener;
    }

    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private PowerManager.WakeLock wakeLock;
    private boolean hasAudioFocus = false;
    private boolean pausedByTransientFocus = false;
    private boolean noisyReceiverRegistered = false;

    private String currentTitle = "GOATEX MUSIC";
    private String currentArtist = "Lecture hors ligne";
    private String currentAlbum = "";
    private String lastCoverDataUrl = "";
    private Bitmap currentBitmap = null;
    private boolean isPlaying = false;

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction()) && isPlaying) {
                dispatchCommand("pause");
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            hasAudioFocus = false;
            pausedByTransientFocus = false;
            if (isPlaying) dispatchCommand("pause");
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (isPlaying) {
                pausedByTransientFocus = true;
                dispatchCommand("pause");
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            hasAudioFocus = true;
            if (pausedByTransientFocus) {
                pausedByTransientFocus = false;
                dispatchCommand("play");
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "goatex:playback");
            wakeLock.setReferenceCounted(false);
        }

        mediaSession = new MediaSession(this, "GoatexMusicSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                dispatchCommand("play");
            }

            @Override
            public void onPause() {
                dispatchCommand("pause");
            }

            @Override
            public void onSkipToNext() {
                dispatchCommand("next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatchCommand("prev");
            }

            @Override
            public void onStop() {
                dispatchCommand("pause");
            }
        });
        mediaSession.setActive(true);

        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(noisyReceiver, filter);
        }
        noisyReceiverRegistered = true;

        startForegroundCompat(buildNotification());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            startForegroundCompat(buildNotification());
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            releasePowerAndFocus();
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_PLAY.equals(action)) {
            dispatchCommand("play");
            return START_STICKY;
        }
        if (ACTION_PAUSE.equals(action)) {
            dispatchCommand("pause");
            return START_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            dispatchCommand(isPlaying ? "pause" : "play");
            return START_STICKY;
        }
        if (ACTION_PREV.equals(action)) {
            dispatchCommand("prev");
            return START_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            dispatchCommand("next");
            return START_STICKY;
        }

        if (intent.hasExtra(EXTRA_TITLE)) {
            String t = intent.getStringExtra(EXTRA_TITLE);
            if (t != null && !t.isEmpty()) currentTitle = t;
        }
        if (intent.hasExtra(EXTRA_ARTIST)) {
            String a = intent.getStringExtra(EXTRA_ARTIST);
            if (a != null && !a.isEmpty()) currentArtist = a;
        }
        if (intent.hasExtra(EXTRA_ALBUM)) {
            String al = intent.getStringExtra(EXTRA_ALBUM);
            currentAlbum = al != null ? al : "";
        }
        if (intent.hasExtra(EXTRA_COVER)) {
            String cover = intent.getStringExtra(EXTRA_COVER);
            updateCoverBitmap(cover);
        }
        if (intent.hasExtra(EXTRA_PLAYING)) {
            isPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false);
        }

        if (isPlaying) {
            pausedByTransientFocus = false;
            acquireAudioFocus();
            acquireWakeLock();
        } else {
            releaseWakeLock();
        }

        updateMediaSessionState();
        Notification notif = buildNotification();
        startForegroundCompat(notif);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        releasePowerAndFocus();
        if (noisyReceiverRegistered) {
            try {
                unregisterReceiver(noisyReceiver);
            } catch (Exception ignored) {
            }
            noisyReceiverRegistered = false;
        }
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Exception ignored) {
            }
            mediaSession = null;
        }
        if (currentBitmap != null && !currentBitmap.isRecycled()) {
            currentBitmap.recycle();
            currentBitmap = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void dispatchCommand(String cmd) {
        MediaCommandListener l = commandListener;
        if (l != null) {
            l.onMediaCommand(cmd);
        }
    }

    private void updateCoverBitmap(String dataUrl) {
        String next = dataUrl != null ? dataUrl : "";
        if (next.equals(lastCoverDataUrl)) return;
        lastCoverDataUrl = next;
        if (currentBitmap != null && !currentBitmap.isRecycled()) {
            currentBitmap.recycle();
            currentBitmap = null;
        }
        if (next.isEmpty()) return;
        try {
            int comma = next.indexOf(',');
            String b64 = comma >= 0 ? next.substring(comma + 1) : next;
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            currentBitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception ignored) {
            currentBitmap = null;
        }
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum);
        if (currentBitmap != null && !currentBitmap.isRecycled()) {
            meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, currentBitmap);
        }
        mediaSession.setMetadata(meta.build());

        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_STOP;
        int state = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState pb = new PlaybackState.Builder()
                .setActions(actions)
                .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, isPlaying ? 1.0f : 0.0f)
                .build();
        mediaSession.setPlaybackState(pb);
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int immFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentPi = PendingIntent.getActivity(this, 0, openIntent, immFlags);

        PendingIntent prevPi = servicePi(1, ACTION_PREV, immFlags);
        PendingIntent togglePi = servicePi(2, ACTION_TOGGLE, immFlags);
        PendingIntent nextPi = servicePi(3, ACTION_NEXT, immFlags);

        Notification.MediaStyle style = new Notification.MediaStyle()
                .setMediaSession(mediaSession != null ? mediaSession.getSessionToken() : null)
                .setShowActionsInCompactView(0, 1, 2);

        Notification.Builder builder = new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(currentTitle)
                .setContentText(currentArtist)
                .setSubText(currentAlbum.isEmpty() ? null : currentAlbum)
                .setContentIntent(contentPi)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOnlyAlertOnce(true)
                .setOngoing(isPlaying)
                .setStyle(style)
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_previous, "Précédent", prevPi).build())
                .addAction(new Notification.Action.Builder(
                        isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        isPlaying ? "Pause" : "Lecture",
                        togglePi).build())
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_next, "Suivant", nextPi).build());

        if (currentBitmap != null && !currentBitmap.isRecycled()) {
            builder.setLargeIcon(currentBitmap);
        }
        return builder.build();
    }

    private PendingIntent servicePi(int reqCode, String action, int flags) {
        Intent i = new Intent(this, PlaybackService.class);
        i.setAction(action);
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    private void startForegroundCompat(Notification notification) {
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIF_ID, notification);
        }
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= 24) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }

    private void createNotificationChannel() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Lecture Audio GOATEX MUSIC",
                NotificationManager.IMPORTANCE_LOW
        );
        ch.setDescription("Contrôles de lecture en arrière-plan et sur l'écran de verrouillage");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private void acquireAudioFocus() {
        if (audioManager == null || hasAudioFocus) return;
        if (Build.VERSION.SDK_INT >= 26) {
            if (focusRequest == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build();
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(attrs)
                        .setAcceptsDelayedFocusGain(true)
                        .setOnAudioFocusChangeListener(focusListener)
                        .build();
            }
            int res = audioManager.requestAudioFocus(focusRequest);
            hasAudioFocus = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        }
    }

    private void releaseAudioFocus() {
        if (audioManager == null || !hasAudioFocus) return;
        if (Build.VERSION.SDK_INT >= 26 && focusRequest != null) {
            audioManager.abandonAudioFocusRequest(focusRequest);
        }
        hasAudioFocus = false;
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire();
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

    private void releasePowerAndFocus() {
        releaseWakeLock();
        releaseAudioFocus();
    }
}
