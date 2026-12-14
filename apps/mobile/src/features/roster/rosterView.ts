import type { MemberGender, RosterMember } from './api';

/** 명부 목록 행에 바로 보이는 개인 항목 (SCR-431) */
export type RosterPrivateListFields = {
  birth_year: number | null;
  gender: MemberGender | null;
  joined_year: number | null;
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** 목록 인라인 메타: 출생연도 · 성별 · 가입연도 */
export function rosterRowMeta(
  row: Pick<RosterMember, 'birth_year' | 'gender' | 'joined_year'>,
  t: Translate,
): string {
  return [
    row.birth_year != null ? String(row.birth_year) : null,
    row.gender ? t(`roster.gender.${row.gender}`) : null,
    row.joined_year != null ? t('roster.edit.joinedYearValue', { year: row.joined_year }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function applyRosterPrivateFields(
  row: RosterMember,
  fields: RosterPrivateListFields,
): RosterMember {
  return {
    ...row,
    birth_year: fields.birth_year,
    gender: fields.gender,
    joined_year: fields.joined_year,
  };
}

export function rosterPrivateListFieldsFrom(
  source: Partial<RosterPrivateListFields> | null | undefined,
): RosterPrivateListFields {
  return {
    birth_year: source?.birth_year ?? null,
    gender: source?.gender ?? null,
    joined_year: source?.joined_year ?? null,
  };
}
