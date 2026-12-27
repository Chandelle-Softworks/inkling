// Makes the generated Android project a Share menu target (INK-4). `cap add android` makes android/ fresh on
// every build, so this runs after `cap sync android` (see .github/workflows/apps.yml): it adds the
// SEND / SEND_MULTIPLE image intent filter to MainActivity's manifest entry and copies the native hand-off
// (native/MainActivity.java + native/InklingSharePlugin.java) over the generated sources. Fails loudly when
// Capacitor's template has changed shape, so CI catches it instead of shipping an app with no share entry.
// Usage (from apps/android): node apply-share-target.mjs android
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SHARE_FILTER = [
  '<intent-filter android:label="Mark up with Inkling">',
  '    <action android:name="android.intent.action.SEND" />',
  '    <action android:name="android.intent.action.SEND_MULTIPLE" />',
  '    <category android:name="android.intent.category.DEFAULT" />',
  '    <data android:mimeType="image/*" />',
  "</intent-filter>",
].join("\n            ");

/** The manifest with the share filter inside MainActivity's <activity>; unchanged when already applied. */
export function addShareFilter(manifest) {
  if (manifest.includes("android.intent.action.SEND")) return manifest;
  if (!manifest.includes("MainActivity")) throw new Error("apply-share-target: MainActivity not in AndroidManifest.xml - Capacitor's template changed?");
  const end = manifest.indexOf("</activity>");
  if (end < 0) throw new Error("apply-share-target: no </activity> in AndroidManifest.xml - Capacitor's template changed?");
  return manifest.slice(0, end) + SHARE_FILTER + "\n        " + manifest.slice(end);
}

function main() {
  const root = process.argv[2];
  if (!root) throw new Error("usage: node apply-share-target.mjs <android project dir>");
  const here = dirname(fileURLToPath(import.meta.url));
  const manifestPath = join(root, "app/src/main/AndroidManifest.xml");
  const before = readFileSync(manifestPath, "utf8");
  const after = addShareFilter(before);
  if (after !== before) writeFileSync(manifestPath, after);
  const sources = join(root, "app/src/main/java/com/chandellesoftworks/inkling");
  for (const name of ["MainActivity.java", "InklingSharePlugin.java"]) copyFileSync(join(here, "native", name), join(sources, name));
  for (const name of ["MainActivity.kt", "InklingSharePlugin.kt"]) rmSync(join(sources, name), { force: true });   // a Kotlin twin would define the same class twice
  console.log("Share target applied: SEND image intent filter + native/ hand-off copied into", root);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
