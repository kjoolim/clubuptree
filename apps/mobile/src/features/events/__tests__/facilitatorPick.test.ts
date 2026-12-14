import { filterFacilitatorCandidates, toggleFacilitatorId } from '../facilitatorPick';

const members = [
  { user_id: 'a', name: '정현우' },
  { user_id: 'b', name: '박총무' },
  { user_id: 'c', name: '이경기' },
];

describe('facilitatorPick (CLU-170 A2)', () => {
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
});
