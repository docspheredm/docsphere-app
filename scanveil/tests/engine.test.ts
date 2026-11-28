import { describe, expect, it } from "vitest";
import {
  applyRedactions, classifyText, cornerBoxes, createImg, detectFilm, findMetadata, hasIdentifyingMetadata,
  homography, applyH, warpQuad, wordsToBoxes, type Img, type Point, type Quad,
} from "@/engine";

/** Fill a convex quad with a "film" texture: mid-grey with bright bone and dark gaps. */
function paintFilm(img: Img, q: Quad, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const inside = (x: number, y: number) => {
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) return false;
    }
    return true;
  };
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (!inside(x, y)) continue;
      const bone = Math.sin(x / 9) * Math.cos(y / 13) > 0.4;
      const v = bone ? 210 + rnd() * 30 : 40 + rnd() * 40;
      const i = (y * img.width + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    }
  }
}
const near = (a: Point, b: Point, tol: number) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;

describe("film detection", () => {
  it("finds a tilted X-ray on a bright lightbox", () => {
    const img = createImg(800, 600, 245);
    const truth: Quad = [{ x: 140, y: 90 }, { x: 650, y: 70 }, { x: 690, y: 520 }, { x: 110, y: 540 }];
    paintFilm(img, truth);
    const r = detectFilm(img);
    expect(r).not.toBeNull();
    r!.quad.forEach((p, i) => expect(near(p, truth[i], 20)).toBe(true));
  });

  it("finds a bright monitor in a dark room", () => {
    const img = createImg(640, 480, 12);
    const truth: Quad = [{ x: 80, y: 60 }, { x: 560, y: 70 }, { x: 550, y: 420 }, { x: 90, y: 410 }];
    // monitor: bright frame with an X-ray inside
    paintFilm(img, truth, 7);
    const r = detectFilm(img);
    expect(r).not.toBeNull();
    r!.quad.forEach((p, i) => expect(near(p, truth[i], 20)).toBe(true));
  });

  it("returns null for an image that is already just the film", () => {
    const img = createImg(300, 300, 0);
    paintFilm(img, [{ x: 0, y: 0 }, { x: 299, y: 0 }, { x: 299, y: 299 }, { x: 0, y: 299 }]);
    expect(detectFilm(img)).toBeNull();
  });
});

describe("perspective warp", () => {
  it("homography maps corners exactly", () => {
    const src = [{ x: 0, y: 0 }, { x: 99, y: 0 }, { x: 99, y: 49 }, { x: 0, y: 49 }];
    const dst = [{ x: 10, y: 20 }, { x: 200, y: 5 }, { x: 210, y: 150 }, { x: 3, y: 140 }];
    const h = homography(src, dst);
    src.forEach((p, i) => {
      const q = applyH(h, p.x, p.y);
      expect(q.x).toBeCloseTo(dst[i].x, 6);
      expect(q.y).toBeCloseTo(dst[i].y, 6);
    });
  });
  it("warps a quad into an upright rectangle of sensible size", () => {
    const img = createImg(400, 300, 255);
    const q: Quad = [{ x: 50, y: 40 }, { x: 350, y: 60 }, { x: 340, y: 260 }, { x: 60, y: 250 }];
    const out = warpQuad(img, q);
    expect(out.width).toBeGreaterThan(270);
    expect(out.height).toBeGreaterThan(180);
    expect(out.data.length).toBe(out.width * out.height * 4);
  });
});

describe("text classification (default-deny)", () => {
  it.each([
    ["L", true], ["R", true], ["AP", true], ["LAT", true], ["12.5mm", true], ["3cm", true], ["T2", true],
  ])("keeps clinical marker %s", (t, keep) => expect(classifyText(t).keep).toBe(keep));

  it.each([
    ["RAMESH", "name_or_word"], ["Kumar,", "name_or_word"], ["12/03/2026", "date"], ["2026-03-12", "date"],
    ["UHID123456", "id_number"], ["9876543210", "id_number"], ["Apollo", "name_or_word"], ["Hospital", "facility"], ["Imaging", "facility"],
  ])("redacts %s (%s)", (t, reason) => {
    const r = classifyText(t);
    expect(r.keep).toBe(false);
    expect(r.reason).toBe(reason);
  });

  it("only suggests low-confidence specks in the middle of the image", () => {
    const boxes = wordsToBoxes(
      [
        { text: "xq", confidence: 20, x0: 480, y0: 380, x1: 500, y1: 395 }, // centre noise
        { text: "xq", confidence: 20, x0: 10, y0: 10, x1: 30, y1: 25 }, // corner: treat as overlay
        { text: "RAMESH", confidence: 92, x0: 40, y0: 700, x1: 160, y1: 730 },
        { text: "R", confidence: 90, x0: 900, y0: 40, x1: 915, y1: 70 },
      ],
      1000, 800,
    );
    const by = (t: string, y: number) => boxes.find((b) => b.text?.includes(t) && Math.abs(b.y - y) < 20)!;
    expect(by("xq", 376).redact).toBe(false);
    expect(by("xq", 6).redact).toBe(true);
    expect(by("RAMESH", 693).redact).toBe(true);
    expect(by("R", 33).redact).toBe(false);
  });

  it("joins words on one line into a single bar", () => {
    const boxes = wordsToBoxes(
      [
        { text: "RAMESH", confidence: 90, x0: 10, y0: 10, x1: 100, y1: 30 },
        { text: "KUMAR", confidence: 90, x0: 110, y0: 11, x1: 190, y1: 31 },
      ],
      1000, 800,
    );
    expect(boxes.filter((b) => b.redact)).toHaveLength(1);
    expect(boxes[0].text).toBe("RAMESH KUMAR");
  });
});

describe("redaction", () => {
  it("paints every pixel in the box solid black and leaves others untouched", () => {
    const img = createImg(50, 40, 200);
    const out = applyRedactions(img, [{ id: "a", x: 5.5, y: 4.2, w: 10, h: 6, source: "manual", reason: "manual", redact: true }]);
    for (let y = 4; y < 11; y++) for (let x = 5; x < 16; x++) expect(out.data[(y * 50 + x) * 4]).toBe(0);
    expect(out.data[(30 * 50 + 30) * 4]).toBe(200);
    expect(img.data[(5 * 50 + 6) * 4]).toBe(200); // original not mutated
  });
  it("skips boxes the user chose to keep", () => {
    const img = createImg(10, 10, 200);
    const out = applyRedactions(img, [{ id: "a", x: 0, y: 0, w: 10, h: 10, source: "ocr", reason: "marker", redact: false }]);
    expect(out.data[0]).toBe(200);
  });
  it("corner preset covers all four corners", () => {
    const b = cornerBoxes(1000, 800);
    expect(b).toHaveLength(4);
    expect(b.map((x) => [x.x, x.y])).toEqual([[0, 0], [700, 0], [0, 704], [700, 704]]);
  });
});

describe("metadata detection", () => {
  const exifJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0, 0]);
  const cleanJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xda, 0, 0]);
  it("spots EXIF in a JPEG", () => {
    expect(findMetadata(exifJpeg)).toContain("exif");
    expect(hasIdentifyingMetadata(exifJpeg)).toBe(true);
  });
  it("passes a JFIF-only JPEG", () => expect(hasIdentifyingMetadata(cleanJpeg)).toBe(false));
});
