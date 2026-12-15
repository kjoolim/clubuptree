import { describe, expect, it } from 'vitest';

import { mapOcrRowsToBulkPreview, reclassifyBulkPreviewRow } from './scorecardOcr.js';

const roster = [
  { userId: '11111111-1111-4111-8111-111111111111', name: '김민수' },
  { userId: '22222222-2222-4222-8222-222222222222', name: '이서연' },
];

describe('mapOcrRowsToBulkPreview', () => {
  it('정상 행은 ok', () => {
    const rows = mapOcrRowsToBulkPreview(
      [
        {
          name: '김민수',
          holes: Array(18).fill(null),
          total: 85,
          confidence: { name: 0.95, total: 0.9 },
        },
      ],
      roster,
      18,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('ok');
    expect(rows[0]?.userId).toBe(roster[0]!.userId);
    expect(rows[0]?.gross).toBe(85);
  });

  it('이름 미매칭은 name_confirm', () => {
    const rows = mapOcrRowsToBulkPreview(
      [{ name: '모르는사람', holes: Array(9).fill(null), total: 40 }],
      roster,
      9,
    );
    expect(rows[0]?.status).toBe('name_confirm');
    expect(rows[0]?.userId).toBeNull();
  });

  it('낮은 신뢰도는 needs_review', () => {
    const rows = mapOcrRowsToBulkPreview(
      [
        {
          name: '김민수',
          holes: Array(18).fill(null),
          total: 85,
          confidence: { name: 0.4, total: 0.9 },
        },
      ],
      roster,
      18,
    );
    expect(rows[0]?.status).toBe('needs_review');
  });

  it('홀 합≠합계는 sum_mismatch', () => {
    const holes = Array.from({ length: 9 }, () => 4);
    const rows = mapOcrRowsToBulkPreview(
      [{ name: '김민수', holes, total: 40, confidence: { total: 0.9 } }],
      roster,
      9,
    );
    expect(rows[0]?.status).toBe('sum_mismatch');
  });
});

describe('reclassifyBulkPreviewRow', () => {
  it('확인 표시 후 ok', () => {
    const row = mapOcrRowsToBulkPreview(
      [
        {
          name: '김민수',
          holes: Array(18).fill(null),
          total: 85,
          confidence: { name: 0.3 },
        },
      ],
      roster,
      18,
    )[0]!;
    expect(row.status).toBe('needs_review');
    const next = reclassifyBulkPreviewRow(row, 18, { markReviewed: true });
    expect(next.status).toBe('ok');
  });
});
