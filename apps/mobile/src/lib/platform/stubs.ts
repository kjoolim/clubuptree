import type {
  AuthProvider,
  ImageProcessor,
  InstallPrompt,
  PushRegistrar,
  QrScanner,
  ShareAdapter,
} from "./types";

/** Stub adapters — real web/native implementations land in later tickets. */

export const pushRegistrar: PushRegistrar = {
  async register() {
    return null;
  },
  async current() {
    return null;
  },
  async unregister() {},
};

export const authProvider: AuthProvider = {
  async signInWithOAuth() {
    throw new Error("AuthProvider는 T-010에서 연결해요");
  },
  async signInWithEmailOtp() {
    throw new Error("AuthProvider는 T-010에서 연결해요");
  },
  async signOut() {},
  async getSession() {
    return null;
  },
};

export const imageProcessor: ImageProcessor = {
  async process() {
    throw new Error("ImageProcessor는 T-072 웹 구현을 써 주세요");
  },
};

export const shareAdapter: ShareAdapter = {
  async share() {
    return "cancelled";
  },
};

export const qrScanner: QrScanner = {
  async scan() {
    return null;
  },
};

export const installPrompt: InstallPrompt = {
  async prompt() {
    return "unavailable";
  },
  isInstallable() {
    return false;
  },
};
