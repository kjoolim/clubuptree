import type { ImagePicker } from "./imagePicker.types";

/** 2차 네이티브: expo-image-picker (T-101). 1차는 웹앱. */
export const imagePicker: ImagePicker = {
  async pickImages() {
    throw new Error("ImagePicker는 웹앱에서 먼저 지원해요");
  },
};
