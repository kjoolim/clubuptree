import type { ImageProcessOptions, ImageProcessor } from "./types";

const DEFAULT: ImageProcessOptions = {
  maxWidth: 2048,
  maxHeight: 2048,
  quality: 0.8,
};

/** Canvas 리사이즈·재인코딩 → EXIF(위치) 제거 (03 §15.2, FR-G04) */
export const imageProcessor: ImageProcessor = {
  async process(input, options = DEFAULT) {
    const blob =
      typeof input === "string"
        ? await (await fetch(input)).blob()
        : input;
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(
      1,
      options.maxWidth / bitmap.width,
      options.maxHeight / bitmap.height,
    );
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      throw new Error("UNSUPPORTED_TYPE");
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const outType =
      options.mimeType ??
      (blob.type === "image/png" ? "image/png" : "image/jpeg");
    const out = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("UNSUPPORTED_TYPE"))),
        outType,
        options.quality,
      );
    });
    return out;
  },
};

export async function blobSha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function blobDimensions(
  blob: Blob,
): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(blob);
  const dims = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return dims;
}
