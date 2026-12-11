import { resolveActiveClubId } from '../resolveActiveClub';

describe('T-015a resolveActiveClubId', () => {
  it('저장한 클럽이 목록에 있으면 그걸 고른다', () => {
    expect(resolveActiveClubId(['a', 'b'], 'b')).toBe('b');
  });

  it('저장한 클럽이 목록에 없으면 버리고, 클럽이 하나면 그걸 고른다', () => {
    expect(resolveActiveClubId(['a'], 'gone')).toBe('a');
  });

  it('클럽이 하나면 저장이 없어도 자동 선택한다', () => {
    expect(resolveActiveClubId(['only'], null)).toBe('only');
  });

  it('클럽이 여러 개이고 저장이 없으면 null이다 (직접 고름)', () => {
    expect(resolveActiveClubId(['a', 'b'], null)).toBeNull();
    expect(resolveActiveClubId(['a', 'b'], 'gone')).toBeNull();
  });

  it('클럽이 없으면 null이다', () => {
    expect(resolveActiveClubId([], 'a')).toBeNull();
    expect(resolveActiveClubId([], null)).toBeNull();
  });
});
