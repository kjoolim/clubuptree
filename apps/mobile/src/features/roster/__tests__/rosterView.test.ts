import {
  applyRosterPrivateFields,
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
});
