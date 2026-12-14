import { isBusyUpdatePath } from '../busyPath';

describe('isBusyUpdatePath (TC-WEB-04)', () => {
  it('일반 탭·상세는 안내를 숨기지 않는다', () => {
    expect(isBusyUpdatePath('/home')).toBe(false);
    expect(isBusyUpdatePath('/match/abc')).toBe(false);
    expect(isBusyUpdatePath('/event/abc')).toBe(false);
    expect(isBusyUpdatePath('/session/abc')).toBe(false);
  });

  it('경기·점수·편성 입력 경로는 안내를 숨긴다', () => {
    expect(isBusyUpdatePath('/match/new/jokgu')).toBe(true);
    expect(isBusyUpdatePath('/match/new/golf')).toBe(true);
    expect(isBusyUpdatePath('/match/abc/dispute')).toBe(true);
    expect(isBusyUpdatePath('/session/s1/game/g1')).toBe(true);
    expect(isBusyUpdatePath('/event/e1/bulk-results')).toBe(true);
    expect(isBusyUpdatePath('/event/e1/teams')).toBe(true);
    expect(isBusyUpdatePath('/event/e1/groups')).toBe(true);
  });

  it('쿼리 문자열이 있어도 같은 판정', () => {
    expect(isBusyUpdatePath('/match/new/jokgu?club=1')).toBe(true);
    expect(isBusyUpdatePath('/home?x=1')).toBe(false);
  });
});
