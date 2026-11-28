// Post-build: inject the full list of app-shell files into out/sw.js so ONE
// online visit makes the whole app (incl. the lazily loaded OCR code) work offline.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

const out = new URL("../out", import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(join(out, "_next/static"))
  .filter((f) => !f.endsWith(".map"))
  .map((f) => "/" + relative(out, f));
const urls = ["/", "/about", "/manifest.webmanifest", "/icons/icon-192.png", "/ocr/worker.min.js", "/ocr/lang/eng.traineddata.gz", ...files];
const hash = createHash("sha256").update(urls.join("\n")).digest("hex").slice(0, 10);
const swPath = join(out, "sw.js");
let sw = readFileSync(swPath, "utf8");
sw = sw.replace(/const VERSION = "[^"]*";/, `const VERSION = "sv-${hash}";`).replace(/const PRECACHE = \[[^\]]*\];/, `const PRECACHE = ${JSON.stringify(urls)};`);
writeFileSync(swPath, sw);
console.log(`sw.js: ${urls.length} files precached (version sv-${hash})`);
