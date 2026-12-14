import {
  filterFacilitatorCandidates,
  placeholderUserIds,
  selectableFacilitatorIds,
  toggleFacilitatorId,
} from '../facilitatorPick';

const members = [
  { user_id: 'a', name: '정현우' },
  { user_id: 'b', name: '박총무' },
  { user_id: 'c', name: '이경기' },
];

describe('facilitatorPick (CLU-170 A2·A3)', () => {
  it('검색어가 없으면 전원', () => {
    expect(filterFacilitatorCandidates(members, '', [])).toEqual(members);
    expect(filterFacilitatorCandidates(members, '  ', [])).toEqual(members);
  });

  it('이름에 검색어가 들어간 회원만', () => {
    expect(filterFacilitatorCandidates(members, '박', [])).toEqual([members[1]]);
  });

  it('이미 고른 회원은 검색어와 달라도 남긴다', () => {
    expect(filterFacilitatorCandidates(members, '박', ['a'])).toEqual([members[0], members[1]]);
  });

  it('선택 토글', () => {
    expect(toggleFacilitatorId([], 'a')).toEqual(['a']);
    expect(toggleFacilitatorId(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('명부 user_id 집합으로 앱 미가입을 판정한다 (user_id 유무 아님)', () => {
    const set = placeholderUserIds([{ user_id: 'c' }, { user_id: 'a' }]);
    expect(set.has('a')).toBe(true);
    expect(set.has('b')).toBe(false);
    expect(selectableFacilitatorIds(['a', 'b', 'c'], set)).toEqual(['b']);
  });
});
