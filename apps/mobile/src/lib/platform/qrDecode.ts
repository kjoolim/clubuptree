import jsQR from 'jsqr';

type BarcodeDetectorLike = {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
};

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

export type QrDecodeSource = {
  /** HTMLVideoElement / HTMLCanvasElement / ImageBitmap 등 */
  bitmapSource?: ImageBitmapSource | null;
  /** jsQR용 ImageData (canvas.getImageData) */
  imageData?: ImageData | null;
};

/**
 * QR 디코더 어댑터 (03 §15.2, FR-A09).
 * BarcodeDetector가 있으면 우선 사용하고, 없으면 jsqr(ImageData)로 폴백한다.
 * iOS Safari·카톡 인앱에는 BarcodeDetector가 없어 jsqr 경로가 필수다.
 */
export async function decodeQr(source: QrDecodeSource): Promise<string | null> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (Detector && source.bitmapSource) {
    try {
      const codes = await new Detector({ formats: ['qr_code'] }).detect(source.bitmapSource);
      const value = codes.find((c) => c.rawValue)?.rawValue?.trim();
      if (value) return value;
    } catch {
      // fall through to jsqr
    }
  }

  const data = source.imageData;
  if (!data || data.width <= 0 || data.height <= 0) return null;

  try {
    const result = jsQR(data.data, data.width, data.height, {
      inversionAttempts: 'attemptBoth',
    });
    const value = result?.data?.trim();
    return value || null;
  } catch {
    return null;
  }
}

/** 테스트·런타임에서 BarcodeDetector 유무를 검사 */
export function hasBarcodeDetector(): boolean {
  return typeof (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector === 'function';
}
