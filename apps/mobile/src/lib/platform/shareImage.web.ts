import type { CardContext, CardImage, ShareImageResult, ShareTextResult } from './shareImage.types';

/** 이미지 카드를 만들 수 있는 플랫폼인지 */
export const canRenderCardImage = true;

function isAbort(e: unknown) {
  return e instanceof Error && e.name === 'AbortError';
}

async function renderPng(card: CardImage): Promise<File | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = card.width;
  canvas.height = card.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // 웹 폰트가 늦게 로드되면 캔버스가 기본 글꼴로 그려진다
  await document.fonts?.ready;
  card.draw(ctx as unknown as CardContext);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return null;
  return new File([blob], `${card.fileName}.png`, { type: 'image/png' });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 이미지 카드 공유. 파일 공유를 못 하는 브라우저(카톡 인앱 등)는 다운로드로 대신한다 */
export async function shareCardImage(card: CardImage): Promise<ShareImageResult> {
  try {
    const file = await renderPng(card);
    if (!file) return 'failed';
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: card.title, text: card.text });
        return 'shared';
      } catch (e) {
        if (isAbort(e)) return 'cancelled';
      }
    }
    download(file);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

export async function saveCardImage(card: CardImage): Promise<ShareImageResult> {
  try {
    const file = await renderPng(card);
    if (!file) return 'failed';
    download(file);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

/** 글 공유. 공유 시트가 없으면 클립보드에 복사한다 */
export async function shareText(title: string, text: string): Promise<ShareTextResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (e) {
      if (isAbort(e)) return 'cancelled';
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // 아래에서 실패로 돌려준다
  }
  return 'failed';
}
