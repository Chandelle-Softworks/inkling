package com.chandellesoftworks.inkling;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Share target: another app's Share menu sends Inkling a picture (the SEND / SEND_MULTIPLE intent filter that
 * apply-share-target.mjs adds to the generated AndroidManifest.xml). The picture is stashed until the page asks
 * for it with getShared() — the same { name, type, data (base64) } shape the Windows app hands over as
 * window.inklingDesktop.file (src/desktop.ts), read by src/share.ts. A share that arrives while the app is
 * already open also notifies "shared", and the page reopens with the picture as its page.
 */
@CapacitorPlugin(name = "InklingShare")
public class InklingSharePlugin extends Plugin {
    private final AtomicReference<JSObject> stash = new AtomicReference<>(null);

    @Override
    public void load() {
        super.load();
        stashFromIntent(getActivity().getIntent(), false);
    }

    @Override
    public void handleOnNewIntent(Intent intent) {
        stashFromIntent(intent, true);
    }

    /** The shared picture, once: { name, type, data (base64) }, or an empty result when nothing was shared. */
    @PluginMethod
    public void getShared(PluginCall call) {
        JSObject shared = stash.getAndSet(null);
        call.resolve(shared != null ? shared : new JSObject());
    }

    private void stashFromIntent(Intent intent, boolean warm) {
        if (intent == null) return;
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri uri = streamExtra(intent);
            if (uri != null) uris.add(uri);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            uris.addAll(streamExtras(intent));
        } else {
            return;
        }
        Uri image = null;
        for (Uri uri : uris) {
            String type = getActivity().getContentResolver().getType(uri);
            if (type != null && type.startsWith("image/")) { image = uri; break; }
        }
        if (image == null) return;
        final Uri target = image;
        new Thread(() -> {
            try {
                byte[] bytes;
                try (InputStream in = getActivity().getContentResolver().openInputStream(target)) {
                    if (in == null) return;
                    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                    bytes = out.toByteArray();
                }
                if (bytes.length == 0) return;
                JSObject shared = new JSObject();
                String name = displayName(target);
                shared.put("name", name != null ? name : "shared picture");
                String type = getActivity().getContentResolver().getType(target);
                shared.put("type", type != null ? type : "image/png");
                shared.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
                stash.set(shared);
                if (warm) notifyListeners("shared", new JSObject());
            } catch (Exception e) {
                Log.e("InklingShare", "could not read the shared picture", e);
            }
        }).start();
    }

    private String displayName(Uri uri) {
        try (Cursor c = getActivity().getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null && !name.trim().isEmpty()) return name;
            }
        } catch (Exception ignored) {
            // no name to show: the caller falls back to "shared picture"
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private Uri streamExtra(Intent intent) {
        if (Build.VERSION.SDK_INT >= 33) return intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        return (Uri) intent.getParcelableExtra(Intent.EXTRA_STREAM);
    }

    @SuppressWarnings("deprecation")
    private List<Uri> streamExtras(Intent intent) {
        ArrayList<Uri> list = Build.VERSION.SDK_INT >= 33
            ? intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri.class)
            : intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
        return list != null ? list : new ArrayList<>();
    }
}
