import { Share } from 'react-native';

import type { CardImage, ShareImageResult, ShareTextResult } from './shareImage.types';

export const canRenderCardImage = false;

/** Native 자리 — 2차(네이티브) 출시 때 이미지 렌더링을 붙인다. 지금은 글 공유만 */
export async function shareCardImage(_card: CardImage): Promise<ShareImageResult> {
  return 'unsupported';
}

export async function saveCardImage(_card: CardImage): Promise<ShareImageResult> {
  return 'unsupported';
}

export async function shareText(title: string, text: string): Promise<ShareTextResult> {
  try {
    const r = await Share.share({ title, message: text });
    return r.action === Share.dismissedAction ? 'cancelled' : 'shared';
  } catch {
    return 'failed';
  }
}
