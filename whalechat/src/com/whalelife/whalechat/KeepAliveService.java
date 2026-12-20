package com.whalelife.whalechat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

/**
 * Keeps the Oh Whale WebView session alive in the background.
 *
 * It runs as a foreground service, holds a partial wake lock and plays a
 * looping silent WAV with volume 0 through MediaPlayer. The notification is
 * required by Android for a foreground service and stays visible while the
 * service is running.
 */
public class KeepAliveService extends Service {
    private static final String TAG = "OhWhaleKeepAlive";
    private static final String CHANNEL_ID = "ohwhale_keepalive";
    private static final int NOTIFICATION_ID = 114515;

    private MediaPlayer player;
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        startForegroundCompat();
        startSilentAudio();
        acquireWakeLock();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundCompat();
        try {
            // Re-own the built-in runtime if the process was restarted by the
            // system (START_STICKY); no-op when MainActivity already started it.
            RuntimeManager.getInstance(getApplicationContext()).ensureStarted();
        } catch (Throwable ignored) {
        }
        if (player != null && !player.isPlaying()) {
            try {
                player.start();
            } catch (Exception error) {
                Log.w(TAG, "Unable to resume silent keep-alive audio", error);
            }
        }
        if (wakeLock != null && !wakeLock.isHeld()) {
            try {
                wakeLock.acquire();
            } catch (Exception error) {
                Log.w(TAG, "Unable to reacquire keep-alive wake lock", error);
            }
        }
        return START_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "哦鲸鲸后台运行",
                NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("保持与 WhaleLife 的连接，常驻播放 0 音量静音音频");
        channel.setShowBadge(false);
        channel.setSound(null, null);
        channel.enableVibration(false);
        manager.createNotificationChannel(channel);
    }

    private void startForegroundCompat() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, open, pendingFlags);

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            builder = new Notification.Builder(this, CHANNEL_ID);
        } else {
            builder = new Notification.Builder(this);
        }
        builder.setSmallIcon(R.drawable.ic_stat_whale)
                .setContentTitle("哦鲸鲸正在运行")
                .setContentText("保持与 WhaleLife 的连接")
                .setContentIntent(contentIntent)
                .setOngoing(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_SERVICE);
        Notification notification;
        if (Build.VERSION.SDK_INT >= 16) {
            notification = builder.build();
        } else {
            notification = builder.getNotification();
        }
        startForeground(NOTIFICATION_ID, notification);
    }

    private void startSilentAudio() {
        if (player != null) return;
        AssetFileDescriptor afd = null;
        try {
            player = new MediaPlayer();
            if (Build.VERSION.SDK_INT >= 21) {
                AudioAttributes attributes = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build();
                player.setAudioAttributes(attributes);
            }
            afd = getResources().openRawResourceFd(R.raw.keepalive_silence);
            if (afd == null) {
                player.release();
                player = null;
                return;
            }
            player.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            player.setLooping(true);
            player.setVolume(0f, 0f);
            player.prepare();
            player.start();
        } catch (Exception error) {
            Log.w(TAG, "Unable to start silent keep-alive audio", error);
            if (player != null) {
                try { player.release(); } catch (Exception ignored) {}
                player = null;
            }
        } finally {
            if (afd != null) {
                try { afd.close(); } catch (Exception ignored) {}
            }
        }
    }

    private void acquireWakeLock() {
        try {
            PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
            if (power == null) return;
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "OhWhale:keepalive");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        } catch (Exception error) {
            Log.w(TAG, "Unable to acquire keep-alive wake lock", error);
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep running after the user swipes the task away; START_STICKY lets
        // the system restart the service if it is reclaimed for memory.
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (player != null) {
            try {
                if (player.isPlaying()) player.stop();
            } catch (Exception ignored) {}
            try { player.release(); } catch (Exception ignored) {}
            player = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) {}
        }
        wakeLock = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
