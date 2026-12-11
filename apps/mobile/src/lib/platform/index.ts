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

export { useOnline } from "./useOnline";
export { onlineMonitor } from "./online";
export type { OnlineMonitor, OnlineStatus } from "./online.types";
