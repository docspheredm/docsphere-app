"use client";
import type { Img } from "./types";

/** Decode a File into an Img, honouring EXIF orientation, downscaled to maxDim. */
export async function fileToImg(file: Blob, maxDim = 3200): Promise<Img> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const s = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const d = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: d.data };
}

export function imgToCanvas(img: Img, canvas?: HTMLCanvasElement): HTMLCanvasElement {
  const c = canvas ?? document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

/** Scale an Img (used to give OCR enough pixels per character). */
export function scaleImg(img: Img, factor: number): Img {
  if (Math.abs(factor - 1) < 0.01) return img;
  const src = imgToCanvas(img);
  const w = Math.max(1, Math.round(img.width * factor)), h = Math.max(1, Math.round(img.height * factor));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, w, h);
  return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
}

/**
 * Encode to a brand-new file from raw pixels. Because only pixels are written,
 * the output carries NO EXIF/GPS/camera/XMP metadata from the original.
 */
export async function encode(img: Img, type: "image/jpeg" | "image/png" = "image/jpeg", quality = 0.92): Promise<Blob> {
  const c = imgToCanvas(img);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), type, quality));
}

/** Draws a small corner badge (free-tier mark) onto a copy of the image. */
export function withBadge(img: Img, text: string): Img {
  const c = imgToCanvas(img);
  const ctx = c.getContext("2d")!;
  const fs = Math.max(12, Math.round(Math.min(img.width, img.height) * 0.025));
  ctx.font = `600 ${fs}px system-ui, sans-serif`;
  const pad = Math.round(fs * 0.5);
  const tw = ctx.measureText(text).width;
  const x = img.width - tw - pad * 3, y = img.height - fs - pad * 3;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.beginPath();
  ctx.roundRect(x, y, tw + pad * 2, fs + pad * 1.4, pad);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  ctx.fillText(text, x + pad, y + pad * 0.7);
  return { width: img.width, height: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
}
