/**
 * Platform adapters (03_ARCHITECTURE §15.2).
 * Platform.OS branches live only inside *.web.ts / *.native.ts implementations.
 */

export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  clear(): Promise<void>;
};

export type PushSubscriptionPayload = {
  endpoint: string;
  keys?: { p256dh?: string; auth?: string };
};

export type PushRegistrar = {
  /** Returns null when push is unavailable (e.g. unsupported browser). */
  register(): Promise<PushSubscriptionPayload | null>;
  /** Existing subscription on this device without prompting, or null. */
  current(): Promise<PushSubscriptionPayload | null>;
  unregister(): Promise<void>;
};

export type AuthSession = {
  accessToken: string;
  refreshToken?: string;
  userId: string;
};

export type AuthProvider = {
  signInWithOAuth(provider: "kakao" | "google" | "apple"): Promise<void>;
  signInWithEmailOtp(email: string): Promise<void>;
  signOut(): Promise<void>;
  getSession(): Promise<AuthSession | null>;
};

export type ImageProcessOptions = {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  /** 지정 시 해당 MIME으로 재인코딩(EXIF 제거). 미지정 시 입력 타입 유지. */
  mimeType?: 'image/jpeg' | 'image/png';
};

export type ImageProcessor = {
  /** Returns a processed blob/uri, or throws with a user-facing message key. */
  process(input: Blob | string, options: ImageProcessOptions): Promise<Blob | string>;
};

export type SharePayload = {
  title: string;
  text?: string;
  url: string;
};

export type ShareAdapter = {
  share(payload: SharePayload): Promise<"shared" | "copied" | "cancelled">;
};

export type QrScanner = {
  /** Resolves with decoded text, or null if cancelled. */
  scan(): Promise<string | null>;
};

export type InstallPromptResult = "accepted" | "dismissed" | "unavailable" | "guide-shown";

export type InstallPrompt = {
  /** Android beforeinstallprompt, iPhone guide, or Kakao in-app browser tip. */
  prompt(): Promise<InstallPromptResult>;
  isInstallable(): boolean;
};
