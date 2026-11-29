// Copies the on-device OCR engine + English model into public/ocr so the app
// never fetches anything from a CDN (works offline, verifiable privacy).
import { cpSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const nm = join(root, "node_modules");
const out = join(root, "public", "ocr");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "core"), { recursive: true });
mkdirSync(join(out, "lang"), { recursive: true });

cpSync(join(nm, "tesseract.js/dist/worker.min.js"), join(out, "worker.min.js"));
for (const f of [
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js",
]) {
  const src = join(nm, "tesseract.js-core", f);
  if (existsSync(src)) cpSync(src, join(out, "core", f));
}
cpSync(join(nm, "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"), join(out, "lang", "eng.traineddata.gz"));
console.log("OCR assets copied to public/ocr");
