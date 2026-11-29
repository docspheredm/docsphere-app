import type { Img, RedactBox } from "./types";

/**
 * Destructively paints redaction boxes solid black on a COPY of the image.
 * (Never blur/pixelate text — those can be reversed or read.)
 */
export function applyRedactions(img: Img, boxes: RedactBox[]): Img {
  const out = new Uint8ClampedArray(img.data);
  for (const b of boxes) {
    if (!b.redact) continue;
    const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y));
    const x1 = Math.min(img.width, Math.ceil(b.x + b.w)), y1 = Math.min(img.height, Math.ceil(b.y + b.h));
    for (let y = y0; y < y1; y++) {
      let i = (y * img.width + x0) * 4;
      for (let x = x0; x < x1; x++, i += 4) {
        out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 255;
      }
    }
  }
  return { width: img.width, height: img.height, data: out };
}

/** Inverts an image (light-on-dark overlay text reads better for OCR when inverted). */
export function invert(img: Img): Img {
  const out = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 255 - img.data[i]; out[i + 1] = 255 - img.data[i + 1]; out[i + 2] = 255 - img.data[i + 2]; out[i + 3] = 255;
  }
  return { width: img.width, height: img.height, data: out };
}
