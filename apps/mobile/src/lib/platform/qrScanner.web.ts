import type { QrScanner } from './types';
import { decodeQr } from './qrDecode';

/**
 * 웹 QrScanner 원샷(사진) 폴백 (03 §15.2).
 * 실시간 뷰파인더는 `LiveQrViewfinder`가 담당한다. T-022a / FR-A09
 */
export const qrScanner: QrScanner = {
  async scan() {
    if (typeof document === 'undefined') return null;

    const file = await pickImage();
    if (!file) return null;

    try {
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        return decodeQr({ bitmapSource: bitmap, imageData });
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
