/** 카드 그리기에 쓰는 캔버스 2D 컨텍스트의 일부 (웹 CanvasRenderingContext2D와 같은 이름) */
export type CardContext = {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  font: string;
  textBaseline: 'top' | 'middle' | 'alphabetic';
  textAlign: 'left' | 'right' | 'center';
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  beginPath(): void;
  roundRect(x: number, y: number, w: number, h: number, r: number): void;
  fill(): void;
  stroke(): void;
};

export type CardImage = {
  width: number;
  height: number;
  /** 확장자 없이 */
  fileName: string;
  title: string;
  /** 이미지와 함께 보내는 글 (공유 시트가 지원할 때) */
  text?: string;
  draw: (ctx: CardContext) => void;
};

/** shared: 공유 시트로 보냄 · downloaded: 파일로 저장 · cancelled: 사용자가 닫음 */
export type ShareImageResult = 'shared' | 'downloaded' | 'cancelled' | 'unsupported' | 'failed';

/** shared: 공유 시트 · copied: 클립보드에 복사 */
export type ShareTextResult = 'shared' | 'copied' | 'cancelled' | 'failed';
