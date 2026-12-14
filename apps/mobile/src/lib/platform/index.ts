/**
 * Platform adapter barrel.
 * Metro resolves `*.web.ts` / `*.native.ts` by platform; this file re-exports the
 * shared interface surface for app code.
 */
export type {
  AuthProvider,
  AuthSession,
  ImageProcessOptions,
  ImageProcessor,
  InstallPrompt,
  InstallPromptResult,
  KeyValueStore,
  PushRegistrar,
  PushSubscriptionPayload,
  QrScanner,
  ShareAdapter,
  SharePayload,
} from "./types";

export { keyValueStore } from "./keyValueStore";
export { qrScanner } from "./qrScanner";
export { imagePicker } from "./imagePicker";
export type { ImagePicker, PickedImage } from "./imagePicker.types";
export { imageProcessor } from "./imageProcessor";
export { blobDimensions, blobSha256Hex } from "./imageProcessor";

export { useOnline } from "./useOnline";
export { onlineMonitor } from "./online";
export type { OnlineMonitor, OnlineStatus } from "./online.types";

export { installPrompt } from "./installPrompt";
