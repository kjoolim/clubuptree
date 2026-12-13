import { decodeQr, hasBarcodeDetector } from '../qrDecode';

jest.mock('jsqr', () => {
  return jest.fn((data: Uint8ClampedArray, width: number, height: number) => {
    // 테스트 픽스처: 첫 바이트가 1이면 성공
    if (width > 0 && height > 0 && data[0] === 1) {
      return { data: 'https://app.example/a/tok.1.sig' };
    }
    return null;
  });
});

describe('qrDecode 어댑터 (FR-A09)', () => {
  const originalDetector = (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;

  afterEach(() => {
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = originalDetector;
    jest.clearAllMocks();
  });

  it('BarcodeDetector가 있으면 그 결과를 쓴다', async () => {
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = class {
      async detect() {
        return [{ rawValue: '  detector-token  ' }];
      }
    };
    const canvas = { width: 1, height: 1 } as unknown as ImageBitmapSource;
    await expect(decodeQr({ bitmapSource: canvas })).resolves.toBe('detector-token');
    expect(hasBarcodeDetector()).toBe(true);
  });

  it('BarcodeDetector가 없거나 실패하면 jsqr로 폴백한다', async () => {
    delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
    expect(hasBarcodeDetector()).toBe(false);

    const imageData = {
      data: new Uint8ClampedArray([1, 0, 0, 255]),
      width: 1,
      height: 1,
    } as ImageData;

    await expect(decodeQr({ imageData })).resolves.toBe('https://app.example/a/tok.1.sig');
  });

  it('이미지 데이터가 없으면 null', async () => {
    delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
    await expect(decodeQr({})).resolves.toBeNull();
  });

  it('jsqr가 못 읽으면 null', async () => {
    delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
    const imageData = {
      data: new Uint8ClampedArray([0, 0, 0, 255]),
      width: 1,
      height: 1,
    } as ImageData;
    await expect(decodeQr({ imageData })).resolves.toBeNull();
  });
});
