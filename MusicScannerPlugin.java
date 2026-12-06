package com.onda.music;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.media.AudioManager;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import android.webkit.WebView;
import android.provider.MediaStore;
import java.util.ArrayList;
import java.util.List;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "MusicScanner", permissions = {
    @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
    @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
    @Permission(alias = "notif", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class MusicScannerPlugin extends Plugin {
    private String alias() { return Build.VERSION.SDK_INT >= 33 ? "audio" : "storage"; }
    private boolean granted() { return getPermissionState(alias()) == PermissionState.GRANTED; }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        List<String> need = new ArrayList<>();
        if (!granted()) need.add(alias());
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notif") != PermissionState.GRANTED) need.add("notif");
        if (need.isEmpty()) { reply(call); return; }
        requestPermissionForAliases(need.toArray(new String[0]), call, "accessResult");
    }

    @PermissionCallback
    private void accessResult(PluginCall call) { reply(call); }

    private void reply(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        call.resolve(r);
    }

    static WebView web;

    @Override
    public void load() { web = getBridge().getWebView(); }

    static void js(final String code) {
        final WebView w = web;
        if (w != null) w.post(new Runnable() { public void run() { w.evaluateJavascript(code, null); } });
    }

    @PluginMethod
    public void updatePlayback(PluginCall call) {
        try {
            String t = call.getString("title", "Onda");
            String ar = call.getString("artist", "");
            String lt = call.getString("letter", "♪");
            double dur = call.getDouble("dur", 0.0);
            double pos = call.getDouble("pos", 0.0);
            boolean pl = call.getBoolean("playing", false);
            int hue = call.getInt("hue", 265);
            Intent i = new Intent(getContext(), MusicService.class);
            i.putExtra("title", t);
            i.putExtra("artist", ar);
            i.putExtra("letter", lt);
            i.putExtra("dur", dur);
            i.putExtra("pos", pos);
            i.putExtra("playing", pl);
            i.putExtra("hue", hue);
            if (MusicService.running || Build.VERSION.SDK_INT < 26) getContext().startService(i);
            else getContext().startForegroundService(i);
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void stopPlayback(PluginCall call) {
        getContext().stopService(new Intent(getContext(), MusicService.class));
        call.resolve();
    }

    // Descarga de letras (solo lrclib.net); se hace aquí para evitar bloqueos CORS del WebView
    @PluginMethod
    public void httpGet(PluginCall call) {
        String u = call.getString("url");
        if (u == null || !u.startsWith("https://lrclib.net/api/")) { call.reject("URL no permitida"); return; }
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(u).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(10000);
            c.setRequestProperty("User-Agent", "Onda/1.0 (reproductor de musica personal)");
            c.setRequestProperty("Accept", "application/json");
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while (in != null && (n = in.read(buf)) > 0) bo.write(buf, 0, n);
            JSObject r = new JSObject();
            r.put("status", code);
            r.put("body", bo.toString("UTF-8"));
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        } finally {
            if (c != null) c.disconnect();
        }
    }

    @PluginMethod
    public void getVolume(PluginCall call) {
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        int cur = am.getStreamVolume(AudioManager.STREAM_MUSIC);
        JSObject r = new JSObject();
        r.put("value", max > 0 ? (double) cur / max : 0.0);
        call.resolve(r);
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            double v = call.getDouble("value", 0.5);
            am.setStreamVolume(AudioManager.STREAM_MUSIC, (int) Math.round(v * max), 0);
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    private static String s(String v) { return v == null ? "" : v; }

    @PluginMethod
    public void scan(PluginCall call) {
        Uri base = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
        String[] cols = {
            MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.MIME_TYPE, MediaStore.Audio.Media.DATE_ADDED
        };
        try (Cursor c = getContext().getContentResolver().query(base, cols,
                MediaStore.Audio.Media.IS_MUSIC + " != 0", null, MediaStore.Audio.Media.DATE_ADDED + " DESC")) {
            JSArray list = new JSArray();
            while (c != null && c.moveToNext()) {
                long id = c.getLong(0);
                String artist = s(c.getString(2));
                JSObject o = new JSObject();
                o.put("id", id);
                o.put("title", s(c.getString(1)));
                o.put("artist", artist.equals("<unknown>") ? "" : artist);
                o.put("dur", c.getLong(3) / 1000.0);
                o.put("name", s(c.getString(4)));
                o.put("mime", s(c.getString(5)));
                o.put("added", c.getLong(6) * 1000);
                o.put("uri", ContentUris.withAppendedId(base, id).toString());
                list.put(o);
            }
            JSObject r = new JSObject();
            r.put("songs", list);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("No se pudo leer la música: " + e.getMessage());
        }
    }
}
