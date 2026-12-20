// Copy text (src/ocr.ts) on the site and in the Android app: Tesseract's worker, its engine (the three LSTM builds; each device loads only the one it
// supports) and the English data, served from our own site instead of a CDN. Run after `vite build`: node scripts/ocr-assets.mjs dist/ocr
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const out = process.argv[2] || "dist/ocr";
mkdirSync(out, { recursive: true });
const nm = "node_modules";
copyFileSync(join(nm, "tesseract.js/dist/worker.min.js"), join(out, "worker.min.js"));
for (const v of ["", "-simd", "-relaxedsimd"]) copyFileSync(join(nm, `tesseract.js-core/tesseract-core${v}-lstm.wasm.js`), join(out, `tesseract-core${v}-lstm.wasm.js`));
copyFileSync(join(nm, "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"), join(out, "eng.traineddata.gz"));
console.log(`OCR assets -> ${out}`);
