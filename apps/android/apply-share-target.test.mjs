// The share filter lands inside MainActivity's <activity>, once, and a changed Capacitor template fails loudly.
import { describe, expect, it } from "vitest";
import { SHARE_FILTER, addShareFilter } from "./apply-share-target.mjs";

const GENERATED = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="Inkling">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

describe("apply-share-target", () => {
  it("adds SEND and SEND_MULTIPLE image intents inside the activity, keeping the launcher filter", () => {
    const out = addShareFilter(GENERATED);
    expect(out).toContain(SHARE_FILTER);
    expect(out).toContain("android.intent.action.SEND_MULTIPLE");
    expect(out).toContain('<data android:mimeType="image/*" />');
    expect(out.indexOf(SHARE_FILTER)).toBeLessThan(out.indexOf("</activity>"));
    expect(out).toContain("android.intent.category.LAUNCHER");
  });
  it("is idempotent and refuses a manifest whose shape changed", () => {
    const once = addShareFilter(GENERATED);
    expect(addShareFilter(once)).toBe(once);
    expect(() => addShareFilter("<manifest><application /></manifest>")).toThrow(/MainActivity/);
    expect(() => addShareFilter('<manifest><activity android:name=".MainActivity"></manifest>')).toThrow(/no <\/activity>/);
  });
});
