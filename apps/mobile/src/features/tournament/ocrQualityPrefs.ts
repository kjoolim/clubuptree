/**
 * OCR 축소 품질 선택 기억 (기기 로컬 keyValueStore). CLU-182.
 */
import { z } from 'zod';

import { keyValueStore } from '../../lib/platform/keyValueStore';
import type { OcrQualityOption } from './scorecardOcrApi';

const KEY = 'clubuptree:scorecardOcrQuality';

const schema = z.enum(['standard', 'high']);

export const DEFAULT_OCR_QUALITY: OcrQualityOption = 'standard';

export async function loadOcrQualityOption(): Promise<OcrQualityOption> {
  try {
    const raw = await keyValueStore.getItem(KEY);
    if (!raw) return DEFAULT_OCR_QUALITY;
    return schema.parse(raw);
  } catch {
    return DEFAULT_OCR_QUALITY;
  }
}

export async function saveOcrQualityOption(option: OcrQualityOption): Promise<void> {
  await keyValueStore.setItem(KEY, option);
}
