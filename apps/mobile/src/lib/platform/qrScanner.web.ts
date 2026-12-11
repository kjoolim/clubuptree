import type { QrScanner } from './types';

type BarcodeDetectorLike = {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
};

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * 웹 QrScanner (03 §15.2) — 카메라로 찍은 사진에서 QR을 읽는다.
 * BarcodeDetector가 없으면 null(붙여넣기 UI로 이어감). T-022a / FR-A09
 */
export const qrScanner: QrScanner = {
  async scan() {
    if (typeof document === 'undefined') return null;
    const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Detector) return null;

    const file = await pickImage();
    if (!file) return null;

    try {
      const bitmap = await createImageBitmap(file);
      try {
        const codes = await new Detector({ formats: ['qr_code'] }).detect(bitmap);
        const value = codes.find((c) => c.rawValue)?.rawValue?.trim();
        return value || null;
      } finally {
        bitmap.close();
      }
    } catch {
      return null;
    }
  },
};

function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.style.display = 'none';
    const cleanup = () => {
      input.remove();
      window.removeEventListener('focus', onFocus);
    };
    const onFocus = () => {
      // 사용자가 피커를 닫으면 change가 안 올 수 있어 짧게 기다린다
      window.setTimeout(() => {
        if (!input.files?.length) {
          cleanup();
          resolve(null);
        }
      }, 800);
    };
    input.addEventListener('change', () => {
      const file = input.files?.[0] ?? null;
      cleanup();
      resolve(file);
    });
    document.body.appendChild(input);
    window.addEventListener('focus', onFocus);
    input.click();
  });
}
