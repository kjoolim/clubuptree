import { describe, expect, it } from 'vitest';

import { lateCancelMemberNotice } from './lateCancel.js';

describe('lateCancelMemberNotice', () => {
  it('정책별 회원 안내를 만든다', () => {
    expect(
      lateCancelMemberNotice({
        cancelDeadlineDays: 3,
        policy: 'full_charge',
      }),
    ).toEqual({ kind: 'full_charge', days: 3 });
    expect(
      lateCancelMemberNotice({
        cancelDeadlineDays: 2,
        policy: 'percent_charge',
        percent: 40,
      }),
    ).toEqual({ kind: 'percent_charge', days: 2, percent: 40 });
    expect(
      lateCancelMemberNotice({
        cancelDeadlineDays: 1,
        policy: 'substitute_first',
      }),
    ).toEqual({ kind: 'substitute_first', days: 1 });
  });

  it('미설정이면 null', () => {
    expect(
      lateCancelMemberNotice({
        cancelDeadlineDays: null,
        policy: 'full_charge',
      }),
    ).toBeNull();
  });
});
