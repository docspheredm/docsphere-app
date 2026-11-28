import type { Img } from "./types";

export function createImg(width: number, height: number, fill = 0): Img {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = fill;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

/** Luma (Rec. 601) as Float32 array. */
export function toGray(img: Img): Float32Array {
  const g = new Float32Array(img.width * img.height);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) {
    g[j] = 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
  }
  return g;
}

/** Area-average downscale of a gray image so that max(w,h) <= maxDim. */
export function downscaleGray(gray: Float32Array, w: number, h: number, maxDim: number) {
  const s = Math.max(1, Math.max(w, h) / maxDim);
  const W = Math.max(1, Math.round(w / s));
  const H = Math.max(1, Math.round(h / s));
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * s), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) * s)));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * s), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) * s)));
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { sum += gray[yy * w + xx]; n++; }
      out[y * W + x] = sum / n;
    }
  }
  return { gray: out, width: W, height: H, scale: s };
}

export function boxBlur3(gray: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(gray.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          sum += gray[yy * w + xx]; n++;
        }
      }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}
