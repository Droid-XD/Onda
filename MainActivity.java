package com.onda.music;

import android.media.AudioManager;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MusicScannerPlugin.class);
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        // «Atrás»: la app lo maneja (cierra reproductor, vuelve a la biblioteca...).
        // Si no hay nada que cerrar, se manda a segundo plano sin parar la música.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge().getWebView();
                w.evaluateJavascript("(function(){try{return window.ondaBack?window.ondaBack():false}catch(e){return false}})()",
                    v -> { if (!"true".equals(v)) moveTaskToBack(true); });
            }
        });
    }

    // Mantiene la música sonando cuando la app pasa a segundo plano
    @Override
    public void onPause() {
        super.onPause();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().onResume();
            getBridge().getWebView().resumeTimers();
        }
    }
}
