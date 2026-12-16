import { findTreasurerUserId, pickDefaultPayerUserId } from '../defaultPayer';

const TREAS = 'a1090000-0000-4000-8000-000000000011';
const SELF = 'a1090000-0000-4000-8000-000000000002';
const OTHER = 'a1090000-0000-4000-8000-000000000003';

describe('defaultPayer (CLU-204)', () => {
  it('직책 이름이 총무인 회원을 고른다', () => {
    expect(
      findTreasurerUserId([
        { user_id: OTHER, title: '회장' },
        { user_id: TREAS, title: '총무' },
        { user_id: SELF, title: '경기이사' },
      ]),
    ).toBe(TREAS);
  });

  it('총무가 없으면 null이다', () => {
    expect(findTreasurerUserId([{ user_id: OTHER, title: '회장' }])).toBeNull();
  });

  it('기본값은 총무, 없으면 본인이다', () => {
    expect(pickDefaultPayerUserId({ treasurerUserId: TREAS, selfUserId: SELF })).toBe(TREAS);
    expect(pickDefaultPayerUserId({ treasurerUserId: null, selfUserId: SELF })).toBe(SELF);
    expect(pickDefaultPayerUserId({ treasurerUserId: null, selfUserId: null })).toBeNull();
  });
});
