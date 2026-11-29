/**
 * Detects metadata segments that can carry identifiers in an encoded file.
 * Used to VERIFY that exported files are clean (canvas re-encode drops them).
 */
export type MetaFinding = "exif" | "xmp" | "iptc" | "icc" | "comment" | "png_text" | "png_exif";

export function findMetadata(bytes: Uint8Array): MetaFinding[] {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes);
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return png(bytes);
  return [];
}

function ascii(b: Uint8Array, start: number, len: number) {
  return String.fromCharCode(...b.subarray(start, start + len));
}

function jpeg(b: Uint8Array): MetaFinding[] {
  const found = new Set<MetaFinding>();
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) break;
    const m = b[i + 1];
    if (m === 0xda || m === 0xd9) break; // start of scan / end
    const len = (b[i + 2] << 8) | b[i + 3];
    const s = i + 4;
    if (m === 0xe1) {
      if (ascii(b, s, 4) === "Exif") found.add("exif");
      else if (ascii(b, s, 28).startsWith("http://ns.adobe.com/xap")) found.add("xmp");
    }
    if (m === 0xed) found.add("iptc");
    if (m === 0xe2 && ascii(b, s, 11) === "ICC_PROFILE") found.add("icc");
    if (m === 0xfe) found.add("comment");
    i += 2 + len;
  }
  return [...found];
}

function png(b: Uint8Array): MetaFinding[] {
  const found = new Set<MetaFinding>();
  let i = 8;
  while (i + 8 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, 4);
    if (type === "tEXt" || type === "iTXt" || type === "zTXt") found.add("png_text");
    if (type === "eXIf") found.add("png_exif");
    if (type === "IEND") break;
    i += 12 + len;
  }
  return [...found];
}

/** Identifying metadata only (an ICC colour profile is not identifying). */
export function hasIdentifyingMetadata(bytes: Uint8Array) {
  return findMetadata(bytes).some((f) => f !== "icc");
}
