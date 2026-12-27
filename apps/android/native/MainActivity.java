package com.chandellesoftworks.inkling;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

/** Capacitor's generated activity, plus the Share target plugin (registered before the bridge starts, as
 *  Capacitor requires). apply-share-target.mjs copies this over the file `cap add android` generates. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(InklingSharePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
