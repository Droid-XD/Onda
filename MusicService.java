package com.onda.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

public class MusicService extends Service {
    static boolean running = false;
    private static final String CH = "onda_play";
    private MediaSession session;
    private PowerManager.WakeLock wl;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable idleStop = new Runnable() { public void run() { stopSelf(); } };
    private String title = "Onda", artist = "", letter = "♪";
    private double dur = 0, pos = 0;
    private boolean playing = false;
    private int hue = 265;
    private Bitmap art;
    private int artHue = -1;
    private String artLetter = "";

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CH, "Reproducción", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        session = new MediaSession(this, "Onda");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { cmd("play"); }
            @Override public void onPause() { cmd("pause"); }
            @Override public void onSkipToNext() { cmd("next"); }
            @Override public void onSkipToPrevious() { cmd("prev"); }
            @Override public void onSeekTo(long p) { cmd("seek:" + (p / 1000.0)); }
        });
        session.setActive(true);
    }

    private void cmd(String c) {
        MusicScannerPlugin.js("window.ondaCmd&&window.ondaCmd('" + c + "')");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        if (a != null && a.startsWith("onda.")) {
            String c = a.substring(5);
            cmd(c.equals("toggle") ? (playing ? "pause" : "play") : c);
            return START_NOT_STICKY;
        }
        if (intent != null) {
            String t = intent.getStringExtra("title");
            String ar = intent.getStringExtra("artist");
            String lt = intent.getStringExtra("letter");
            title = t != null ? t : "Onda";
            artist = ar != null ? ar : "";
            letter = lt != null ? lt : "♪";
            dur = intent.getDoubleExtra("dur", 0);
            pos = intent.getDoubleExtra("pos", 0);
            playing = intent.getBooleanExtra("playing", false);
            hue = intent.getIntExtra("hue", 265);
        }
        render();
        return START_NOT_STICKY;
    }

    private PendingIntent act(String a) {
        Intent i = new Intent(this, MusicService.class).setAction(a);
        return PendingIntent.getService(this, a.hashCode(), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification.Action action(int icon, String label, String a) {
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, act(a)).build();
    }

    private Bitmap makeArt(int hue, String letter) {
        int sz = 256;
        Bitmap bm = Bitmap.createBitmap(sz, sz, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bm);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        int c1 = Color.HSVToColor(new float[] { hue, 0.65f, 0.9f });
        int c2 = Color.HSVToColor(new float[] { (hue + 55) % 360, 0.7f, 0.6f });
        p.setShader(new LinearGradient(0, 0, sz, sz, c1, c2, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, sz, sz, p);
        p.setShader(null);
        p.setColor(0xB3FFFFFF);
        p.setTextSize(140);
        p.setTextAlign(Paint.Align.CENTER);
        p.setFakeBoldText(true);
        c.drawText(letter, sz / 2f, sz / 2f + 50, p);
        return bm;
    }

    private void render() {
        if (art == null || artHue != hue || !artLetter.equals(letter)) {
            art = makeArt(hue, letter);
            artHue = hue;
            artLetter = letter;
        }
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (dur * 1000))
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art)
            .build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, (long) (pos * 1000), playing ? 1f : 0f)
            .build());

        PendingIntent open = PendingIntent.getActivity(this, 0, getPackageManager().getLaunchIntentForPackage(getPackageName()),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(artist)
            .setLargeIcon(art)
            .setContentIntent(open)
            .setOngoing(playing)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(action(android.R.drawable.ic_media_previous, "Anterior", "onda.prev"))
            .addAction(action(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pausar" : "Reproducir", "onda.toggle"))
            .addAction(action(android.R.drawable.ic_media_next, "Siguiente", "onda.next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        Notification n = b.build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, n);

        h.removeCallbacks(idleStop);
        if (wl == null) {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "onda:play");
        }
        if (playing) {
            if (!wl.isHeld()) wl.acquire(6 * 60 * 60 * 1000L);
        } else {
            if (wl.isHeld()) wl.release();
            h.postDelayed(idleStop, 10 * 60 * 1000L);
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        running = false;
        h.removeCallbacks(idleStop);
        if (wl != null && wl.isHeld()) wl.release();
        wl = null;
        if (session != null) { session.setActive(false); session.release(); }
        super.onDestroy();
    }
}
