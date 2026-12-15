import type { ReactElement } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { ReceiptPanel } from '../components/ReceiptPanel';

const ITEM = 'a1090000-0000-4000-8000-000000000001';
const EVENT = 'a1090000-0000-4000-8000-000000000010';
const CLUB = 'c1090000-0000-4000-8000-000000000001';
const USER = 'a1090000-0000-4000-8000-000000000002';
const MEDIA = 'm1090000-0000-4000-8000-0000000000aa';

const mockList = jest.fn();
const mockRecognize = jest.fn();
const mockAttach = jest.fn();
const mockEnsureAlbum = jest.fn();
const mockUpload = jest.fn();
const mockPrepare = jest.fn();
const mockPickImages = jest.fn();
const mockApply = jest.fn();
const mockNotice = jest.fn();

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: USER } }),
}));

jest.mock('../../../lib/platform', () => ({
  imagePicker: {
    pickImages: (...a: unknown[]) => mockPickImages(...a),
  },
}));

jest.mock('../receiptOcrApi', () => {
  class ReceiptOcrError extends Error {
    code: string;
    constructor(mockCode: string) {
      super(mockCode);
      this.code = mockCode;
      this.name = mockCode;
    }
  }
  return {
    ReceiptOcrError,
    listEventItemReceipts: (...a: unknown[]) => mockList(...a),
    recognizeReceipt: (...a: unknown[]) => mockRecognize(...a),
    attachEventItemReceipt: (...a: unknown[]) => mockAttach(...a),
    ensureReceiptAlbum: (...a: unknown[]) => mockEnsureAlbum(...a),
    uploadReceiptProofs: (...a: unknown[]) => mockUpload(...a),
    prepareReceiptOcrImage: (...a: unknown[]) => mockPrepare(...a),
  };
});

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string | number>) => {
      const map: Record<string, string> = {
        'settlement.receipt.title': '영수증',
        'settlement.receipt.hint': '영수증을 찍으면 총액을 읽어 와요',
        'settlement.receipt.empty': '아직 영수증이 없어요',
        'settlement.receipt.quality.standard': '표준',
        'settlement.receipt.quality.high': '고화질',
        'settlement.receipt.scan': '영수증 찍고 인식',
        'settlement.receipt.attachOnly': '사진만 첨부',
        'settlement.receipt.confirmTitle': '영수증 확인',
        'settlement.receipt.cancel': '닫기',
        'settlement.receipt.needsReview': '확인이 필요해요',
        'settlement.receipt.store': `가게 ${opts?.name ?? ''}`,
        'settlement.receipt.date': `날짜 ${opts?.date ?? ''}`,
        'settlement.receipt.unknown': '모름',
        'settlement.receipt.total': '총액',
        'settlement.receipt.applyTotal': '총액에 반영',
        'settlement.receipt.applied': '영수증을 반영했어요',
        'settlement.receipt.attachedOnly': '사진을 첨부했어요',
        'settlement.receipt.ocrUnavailable': '인식 없이 사진만 첨부했어요',
        'settlement.receipt.albumTitle': '영수증',
        'settlement.receipt.thumb': `영수증 ${opts?.n ?? ''}`,
      };
      return map[key] ?? key;
    },
  }),
}));

const initialMetrics = {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderPanel(node: ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={initialMetrics}>
      <ThemeProvider>{node}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('ReceiptPanel (CLU-186 PR5)', () => {
  beforeEach(() => {
    mockList.mockReset().mockResolvedValue([]);
    mockRecognize.mockReset();
    mockAttach.mockReset().mockResolvedValue('r1090000-0000-4000-8000-0000000000ad');
    mockEnsureAlbum.mockReset().mockResolvedValue('album-1');
    mockUpload.mockReset().mockResolvedValue([MEDIA]);
    mockPrepare.mockReset().mockResolvedValue({
      mime: 'image/jpeg',
      data_base64: 'abc',
    });
    mockPickImages.mockReset().mockResolvedValue([
      {
        clientId: 'c1',
        mime: 'image/jpeg',
        source: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
      },
    ]);
    mockApply.mockReset();
    mockNotice.mockReset();
    global.fetch = jest.fn(async () => ({
      blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
    })) as unknown as typeof fetch;
  });

  it('인식 결과 시트에서 총액에 반영한다', async () => {
    mockRecognize.mockResolvedValue({
      store_name: '테스트 식당',
      date: '2026-12-15',
      total: 45000,
      currency: 'KRW',
      items: [{ name: '정식', qty: 3, amount: 45000 }],
      needs_review: false,
    });

    const ui = await renderPanel(
      <ReceiptPanel
        itemId={ITEM}
        eventId={EVENT}
        clubId={CLUB}
        canEdit
        busy={false}
        onApplyTotal={mockApply}
        onNotice={mockNotice}
        onError={jest.fn()}
      />,
    );

    expect(await ui.findByRole('header', { name: '영수증' })).toBeTruthy();
    fireEvent.press(ui.getByRole('button', { name: '영수증 찍고 인식' }));

    expect(await ui.findByRole('header', { name: '영수증 확인' })).toBeTruthy();
    expect(ui.getByDisplayValue('45,000')).toBeTruthy();

    fireEvent.press(ui.getByRole('button', { name: '총액에 반영' }));

    await waitFor(() => {
      expect(mockAttach).toHaveBeenCalled();
      expect(mockApply).toHaveBeenCalledWith(45000);
      expect(mockNotice).toHaveBeenCalledWith('영수증을 반영했어요');
    });
  });
});
