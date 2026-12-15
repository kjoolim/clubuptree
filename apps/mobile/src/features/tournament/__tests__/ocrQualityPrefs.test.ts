import { keyValueStore } from '../../../lib/platform/keyValueStore';
import {
  DEFAULT_OCR_QUALITY,
  loadOcrQualityOption,
  saveOcrQualityOption,
} from '../ocrQualityPrefs';

describe('ocrQualityPrefs', () => {
  beforeEach(async () => {
    await keyValueStore.clear();
  });

  it('기본값은 표준이다', async () => {
    await expect(loadOcrQualityOption()).resolves.toBe('standard');
    expect(DEFAULT_OCR_QUALITY).toBe('standard');
  });

  it('마지막 선택을 기기에 기억한다', async () => {
    await saveOcrQualityOption('high');
    await expect(loadOcrQualityOption()).resolves.toBe('high');
    await saveOcrQualityOption('standard');
    await expect(loadOcrQualityOption()).resolves.toBe('standard');
  });

  it('잘못된 값은 표준으로 되돌린다', async () => {
    await keyValueStore.setItem('clubuptree:scorecardOcrQuality', 'ultra');
    await expect(loadOcrQualityOption()).resolves.toBe('standard');
  });
});
