import {
  applyRosterPrivateFields,
  buildRosterDirectory,
  filterRosterDirectory,
  rosterDirectoryCounts,
  rosterPrivateListFieldsFrom,
  rosterRowMeta,
} from '../rosterView';

const t = (key: string, options?: Record<string, unknown>) => {
  if (key === 'roster.gender.male') return '남';
  if (key === 'roster.gender.female') return '여';
  if (key === 'roster.edit.joinedYearValue') return `${options?.year as number}년 가입`;
  return key;
};

describe('rosterView', () => {
  it('목록 인라인 메타에 출생·성별·가입연도를 붙인다', () => {
    expect(
      rosterRowMeta(
        { birth_year: 1962, gender: 'male', joined_year: 2010 },
        t,
      ),
    ).toBe('1962 · 남 · 2010년 가입');
    expect(rosterRowMeta({ birth_year: null, gender: null, joined_year: null }, t)).toBe('');
    expect(rosterRowMeta({ birth_year: null, gender: 'female', joined_year: null }, t)).toBe('여');
  });

  it('낙관적 패치를 행에 합친다', () => {
    const row = {
      user_id: 'e5555555-5555-4555-8555-555555555555',
      name: '황명부',
      is_placeholder: true,
      birth_year: null as number | null,
      gender: null as 'male' | null,
      joined_year: null as number | null,
    };
    expect(
      applyRosterPrivateFields(row, {
        birth_year: 1965,
        gender: 'male',
        joined_year: 2015,
      }),
    ).toEqual({
      ...row,
      birth_year: 1965,
      gender: 'male',
      joined_year: 2015,
    });
  });

  it('null 소스를 빈 개인 항목으로 정규화한다', () => {
    expect(rosterPrivateListFieldsFrom(null)).toEqual({
      birth_year: null,
      gender: null,
      joined_year: null,
    });
  });

  it('앱 가입·미가입을 합쳐 이름순으로 만든다', () => {
    const rows = buildRosterDirectory(
      [
        { user_id: 'u-joined', name: '박가입' },
        { user_id: 'u-place', name: '가명부' },
      ],
      [
        {
          user_id: 'u-place',
          birth_year: 1962,
          gender: 'male',
          joined_year: 2010,
        },
      ],
      [{ user_id: 'u-joined', birth_year: 1980, gender: 'female', joined_year: 2020 }],
    );
    expect(rows.map((r) => r.name)).toEqual(['가명부', '박가입']);
    expect(rows[0]).toMatchObject({
      user_id: 'u-place',
      is_placeholder: true,
      birth_year: 1962,
      gender: 'male',
    });
    expect(rows[1]).toMatchObject({
      user_id: 'u-joined',
      is_placeholder: false,
      gender: 'female',
    });
    expect(rosterDirectoryCounts(rows)).toEqual({ total: 2, joined: 1, notJoined: 1 });
  });

  it('회원 구분·성별 미입력 필터를 건다', () => {
    const rows = buildRosterDirectory(
      [
        { user_id: 'a', name: '가입A' },
        { user_id: 'b', name: '명부B' },
        { user_id: 'c', name: '명부C' },
      ],
      [
        { user_id: 'b', birth_year: null, gender: null, joined_year: null },
        { user_id: 'c', birth_year: null, gender: 'female', joined_year: null },
      ],
      [{ user_id: 'a', gender: 'male' }],
    );
    expect(filterRosterDirectory(rows, { membership: 'joined', genderMissingOnly: false })).toEqual(
      [expect.objectContaining({ user_id: 'a' })],
    );
    expect(
      filterRosterDirectory(rows, { membership: 'not_joined', genderMissingOnly: false }).map(
        (r) => r.user_id,
      ),
    ).toEqual(['b', 'c']);
    expect(
      filterRosterDirectory(rows, { membership: 'all', genderMissingOnly: true }).map(
        (r) => r.user_id,
      ),
    ).toEqual(['b']);
  });
});
