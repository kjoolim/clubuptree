import type { QrScanner } from './types';

/** 네이티브 카메라 스캔은 T-101(expo-camera). 지금은 붙여넣기 UI로 이어간다. */
export const qrScanner: QrScanner = {
  async scan() {
    return null;
  },
};
