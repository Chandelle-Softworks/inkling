package com.chandellesoftworks.inkling;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/** Capacitor's generated activity, plus the Share target plugin (registered before the bridge starts, as
 *  Capacitor requires). apply-share-target.mjs copies this over the file `cap add android` generates. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(InklingSharePlugin.class);
        super.onCreate(savedInstanceState);
        applyPalette(getResources().getConfiguration());
    }

    // Capacitor handles uiMode without recreating this activity. Match the title and footer
    // when the device switches theme, keeping dark bars where only white icons are supported.
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        applyPalette(config);
    }

    private void applyPalette(Configuration config) {
        boolean light = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) != Configuration.UI_MODE_NIGHT_YES;
        Window window = getWindow();
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        window.setStatusBarColor(light && Build.VERSION.SDK_INT >= 23 ? 0xffd3eee4 : 0xff304369);
        window.setNavigationBarColor(light && Build.VERSION.SDK_INT >= 26 ? 0xfffffcf4 : 0xff243154);
        bars.setAppearanceLightStatusBars(light);
        bars.setAppearanceLightNavigationBars(light);
        if (bridge != null) {
            bridge.getWebView().setBackgroundColor(light ? 0xffe2eee9 : 0xff1a2340);
        }
    }
}
