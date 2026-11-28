// End-to-end: real browser, real on-device OCR, synthetic X-ray photo.
// Run: npm run build && npm run e2e   (serves ./out on :4317)
import { createRequire } from "node:module";
// Uses the machine's pre-installed Playwright (global) or a local one.
const { chromium } = createRequire(import.meta.url)("playwright");
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";

const OUT = new URL("../../out", import.meta.url).pathname;
const SHOTS = process.env.SHOTS_DIR;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".gz": "application/gzip", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = join(OUT, p);
  if (existsSync(f + ".html")) f += ".html";
  else if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" });
  res.end(readFileSync(f));
}).listen(4317);

const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const foreign = [];
const posts = [];
page.on("request", (r) => {
  const u = new URL(r.url());
  if (!["localhost", "127.0.0.1"].includes(u.hostname) && !["blob:", "data:"].includes(u.protocol)) foreign.push(r.url());
  if (!["GET", "HEAD"].includes(r.method())) posts.push(`${r.method()} ${r.url()} [${r.resourceType()}]`);
});
page.on("pageerror", (e) => fail("page error: " + e.message));
page.on("response", (r) => { if (r.status() === 404) console.log("[404]", r.url()); });
page.on("console", (m) => { if (m.type() === "error") console.log("[console]", m.text()); });

await page.goto("http://localhost:4317/");

// 1. Build a synthetic "photo of an X-ray on a lightbox" with burned-in PHI + EXIF/GPS.
const jpegB64 = await page.evaluate(async () => {
  const c = document.createElement("canvas");
  c.width = 1600; c.height = 1200;
  const g = c.getContext("2d");
  g.fillStyle = "#f2f2ee"; g.fillRect(0, 0, 1600, 1200); // lightbox
  g.save();
  g.translate(800, 600); g.rotate(-0.05);
  g.fillStyle = "#111"; g.fillRect(-560, -460, 1120, 920); // film
  // "bones"
  g.fillStyle = "#c9c9c9";
  g.beginPath(); g.ellipse(-60, -80, 70, 330, 0.1, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(80, 150, 60, 260, -0.1, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#e8e8e8"; g.font = "bold 34px Arial";
  g.fillText("RAMESH KUMAR", -520, -400);
  g.fillText("UHID 4482913", -520, -355);
  g.fillText("12/03/2026", 230, -400);
  g.fillText("APOLLO IMAGING", 180, 420);
  g.font = "bold 72px Arial"; g.fillText("R", 440, -300);
  g.restore();
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.92));
  const b = new Uint8Array(await blob.arrayBuffer());
  // inject an APP1 "Exif" segment (stands in for camera/GPS data)
  const payload = new TextEncoder().encode("Exif\0\0GPS 19.07N 72.87E iPhone 15");
  const seg = new Uint8Array(4 + payload.length);
  seg.set([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 255]); seg.set(payload, 4);
  const out = new Uint8Array(b.length + seg.length);
  out.set(b.subarray(0, 2)); out.set(seg, 2); out.set(b.subarray(2), 2 + seg.length);
  let s = ""; out.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s);
});
const input = Buffer.from(jpegB64, "base64");
if (!input.includes(Buffer.from("Exif"))) fail("test image should contain EXIF");
writeFileSync("/tmp/sv-input.jpg", input);

// 2. Load it
await page.locator('input[type=file]:not([capture])').setInputFiles("/tmp/sv-input.jpg");
await page.getByText("We found the film").waitFor({ timeout: 15000 }).catch(() => fail("film was not auto-detected"));
if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-crop.png` });
await page.getByRole("button", { name: /Straighten & crop/ }).click();

// 3. OCR on-device
const tOcr = Date.now();
await page.getByText(/Reading text|Loading on-device/).first().waitFor({ timeout: 30000 });
await page.waitForFunction(() => !/Reading text|Double-checking|Loading on-device/.test(document.body.innerText), null, { timeout: 180000 });
if (await page.getByText("Automatic text detection failed").count()) fail("OCR failed in browser");
console.log(`OCR took ${((Date.now() - tOcr) / 1000).toFixed(1)}s`);
const list = await page.locator("aside").innerText();
console.log("--- detected ---\n" + list.split("\n").filter((l) => l.includes("·")).join("\n"));
if (process.env.DUMP) writeFileSync(process.env.DUMP, Buffer.from((await page.evaluate(() => document.querySelector("canvas").toDataURL("image/png"))).split(",")[1], "base64"));
for (const t of ["RAMESH", "4482913", "12/03/2026", "APOLLO"]) if (!list.includes(t)) fail(`did not detect ${t}`);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-review.png` });

// 4. Export
await page.getByRole("button", { name: /Check & share/ }).click();
await page.getByText(/No readable text left|still visible/).waitFor({ timeout: 120000 });
const safety = await page.locator("aside").first().innerText();
console.log("--- safety ---\n" + safety.split("\n").slice(0, 4).join("\n"));
if (!safety.includes("No readable text left")) fail("residual text after redaction");
if (!safety.includes("No hidden data")) fail("hidden metadata in output");
await page.getByText(/I've looked at the whole image/).click();
if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-export.png` });
const [dl] = await Promise.all([page.waitForEvent("download"), page.getByText("Save image").click()]);
const outPath = await dl.path();
const bytes = readFileSync(outPath);
console.log("download:", dl.suggestedFilename(), bytes.length, "bytes");
if (bytes.includes(Buffer.from("Exif")) || bytes.includes(Buffer.from("GPS"))) fail("EXIF/GPS survived in output");
if (!/^deidentified-[0-9a-f]{8}\.jpg$/.test(dl.suggestedFilename())) fail("output filename not generic");

// 5. Privacy: no third-party requests, no uploads at all
if (foreign.length) fail("third-party requests: " + foreign.join(", "));
if (posts.length) fail("non-GET requests (possible upload): " + posts.join(", "));
// 6. Offline / airplane mode on a phone: visit once online, then cut the network.
const { devices } = createRequire(import.meta.url)("playwright");
const mctx = await browser.newContext({ ...devices["Pixel 7"], acceptDownloads: true });
const m = await mctx.newPage();
m.on("pageerror", (e) => fail("mobile page error: " + e.message));
m.on("console", (x) => { if (x.type() === "error" && !/Estimating/.test(x.text())) console.log("[m console]", x.text()); });
m.on("requestfailed", (r) => console.log("[m reqfailed]", r.url(), r.failure()?.errorText));
await m.goto("http://localhost:4317/");
await m.evaluate(() => navigator.serviceWorker.ready);
// wait (poll) until the warm-up has cached the device's OCR engine + model
const dumpCache = () => m.evaluate(async () => {
  const out = [];
  for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes("/ocr/")) out.push(r.url.split("/ocr/")[1]);
  return out;
});
let cached = [];
for (let i = 0; i < 60; i++) {
  cached = await dumpCache();
  if (cached.some((u) => u.startsWith("core/")) && cached.some((u) => u.includes("traineddata"))) break;
  await m.waitForTimeout(1000);
}
if (!cached.some((u) => u.startsWith("core/"))) fail("OCR engine was not cached for offline use");
console.log("cached for offline:", cached.join(", "));
await mctx.setOffline(true);
await m.reload();
await m.getByText("Take photo").waitFor({ timeout: 10000 }).catch(() => fail("app did not load offline"));
await m.locator('input[type=file]:not([capture])').setInputFiles("/tmp/sv-input.jpg");
await m.getByRole("button", { name: /Straighten & crop/ }).click();
await m.getByText(/Reading text|Loading on-device/).first().waitFor({ timeout: 30000 });
await m.waitForFunction(() => !/Reading text|Double-checking|Loading on-device/.test(document.body.innerText), null, { timeout: 180000 });
const mlist = await m.locator("aside").innerText();
for (const t of ["RAMESH", "4482913"]) if (!mlist.includes(t)) fail(`offline: did not detect ${t}`);
if (SHOTS) await m.screenshot({ path: `${SHOTS}/4-mobile-offline-review.png` });
await m.getByRole("button", { name: /Check & share/ }).click();
await m.getByText(/No readable text left|still visible|couldn't run/).waitFor({ timeout: 120000 });
if (SHOTS) await m.screenshot({ path: `${SHOTS}/5-mobile-offline-export.png`, fullPage: true });
console.log("offline phone run:", (await m.locator("aside").first().innerText()).split("\n").slice(1, 2).join(" "));

console.log(process.exitCode ? "E2E FAILED" : "E2E PASSED");
await browser.close();
server.close();
