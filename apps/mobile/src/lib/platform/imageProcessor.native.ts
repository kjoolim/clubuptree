import type { ImageProcessor } from "./types";

/** 2차: expo-image-manipulator (T-101) */
export const imageProcessor: ImageProcessor = {
  async process() {
    throw new Error("ImageProcessor는 웹앱에서 먼저 지원해요");
  },
};

export async function blobSha256Hex(_blob: Blob): Promise<string> {
  throw new Error("ImageProcessor는 웹앱에서 먼저 지원해요");
}

export async function blobDimensions(
  _blob: Blob,
): Promise<{ width: number; height: number }> {
  throw new Error("ImageProcessor는 웹앱에서 먼저 지원해요");
}
