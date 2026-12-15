import { recognizeReceipt, ReceiptOcrError } from '../receiptOcrApi';

const mockInvoke = jest.fn();
jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    functions: { invoke: (...a: unknown[]) => mockInvoke(...a) },
    rpc: jest.fn(),
    from: jest.fn(),
  }),
}));

jest.mock('../../media/api', () => ({
  createAlbum: jest.fn(),
  listAlbums: jest.fn(async () => []),
}));

jest.mock('../../media/upload', () => ({
  prepareImages: jest.fn(),
  uploadPreparedBatch: jest.fn(),
}));

jest.mock('../../../lib/platform', () => ({
  blobSha256Hex: jest.fn(async () => 'sha'),
  imageProcessor: { process: jest.fn() },
}));

const ITEM = 'a1090000-0000-4000-8000-000000000001';
const CLUB = 'c1090000-0000-4000-8000-000000000001';

describe('receiptOcrApi (CLU-186 PR5)', () => {
  beforeEach(() => mockInvoke.mockReset());

  it('성공 응답을 zod로 검증한다', async () => {
    mockInvoke.mockResolvedValue({
      data: {
        store_name: '식당',
        date: '2026-12-15',
        total: 10000,
        items: [{ name: '김밥', qty: 2, amount: 10000 }],
        needs_review: false,
        remaining: 18,
      },
      error: null,
    });
    await expect(
      recognizeReceipt({
        itemId: ITEM,
        clubId: CLUB,
        images: [{ mime: 'image/jpeg', data_base64: 'abc' }],
      }),
    ).resolves.toMatchObject({ store_name: '식당', total: 10000 });
  });

  it('403을 ReceiptOcrError로 올린다', async () => {
    mockInvoke.mockResolvedValue({
      data: { error: { code: 'FORBIDDEN' } },
      error: null,
    });
    await expect(
      recognizeReceipt({
        itemId: ITEM,
        clubId: CLUB,
        images: [{ mime: 'image/jpeg', data_base64: 'abc' }],
      }),
    ).rejects.toBeInstanceOf(ReceiptOcrError);
  });
});
