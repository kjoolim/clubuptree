import { pickMySettlementSummary, transferStatusLabelKey } from '../mySettlementSummary';

describe('mySettlementSummary (CLU-186 PR4)', () => {
  it('미송금을 우선 고른다', () => {
    const pick = pickMySettlementSummary([
      {
        item_id: 'a1090000-0000-4000-8000-000000000001',
        title: '저녁',
        amount: 10000,
        transfer_status: 'confirmed',
        delta: null,
      },
      {
        item_id: 'a1090000-0000-4000-8000-000000000002',
        title: '점심',
        amount: 25000,
        transfer_status: 'none',
        delta: null,
      },
    ]);
    expect(pick?.amount).toBe(25000);
    expect(pick?.transfer_status).toBe('none');
  });

  it('상태 라벨 키를 낸다', () => {
    expect(transferStatusLabelKey('none')).toBe('settlement.summary.beforeTransfer');
    expect(transferStatusLabelKey('claimed')).toBe('settlement.summary.waiting');
    expect(transferStatusLabelKey('confirmed')).toBe('settlement.summary.done');
  });
});
