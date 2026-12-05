package com.onda.music;

import android.Manifest;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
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
    @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
})
public class MusicScannerPlugin extends Plugin {
    private String alias() { return Build.VERSION.SDK_INT >= 33 ? "audio" : "storage"; }
    private boolean granted() { return getPermissionState(alias()) == PermissionState.GRANTED; }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (granted()) { reply(call); return; }
        requestPermissionForAlias(alias(), call, "accessResult");
    }

    @PermissionCallback
    private void accessResult(PluginCall call) { reply(call); }

    private void reply(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        call.resolve(r);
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
