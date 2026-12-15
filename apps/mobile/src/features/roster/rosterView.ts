import type { MemberGender, RosterMember } from './api';

/** 명부 목록 행에 바로 보이는 개인 항목 (SCR-431) */
export type RosterPrivateListFields = {
  birth_year: number | null;
  gender: MemberGender | null;
  joined_year: number | null;
};

/** SCR-431 전체 활성 회원 행 — 앱 가입 + 명부(미가입) */
export type RosterDirectoryMember = {
  user_id: string;
  name: string;
  is_placeholder: boolean;
  birth_year: number | null;
  gender: MemberGender | null;
  joined_year: number | null;
};

export type RosterMembershipFilter = 'all' | 'joined' | 'not_joined';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * list_club_members(활성 전체) ∩ list_roster_members(자리 계정) + member_private.
 * list_roster_members는 바꾸지 않는다(진행자 후보 등 다른 호출부 유지).
 */
export function buildRosterDirectory(
  clubMembers: readonly { user_id: string; name: string }[],
  rosterPlaceholders: readonly Pick<
    RosterMember,
    'user_id' | 'birth_year' | 'gender' | 'joined_year'
  >[],
  privateRows: readonly ({ user_id: string } & Partial<RosterPrivateListFields>)[] = [],
): RosterDirectoryMember[] {
  const placeholders = new Set(rosterPlaceholders.map((r) => r.user_id));
  const privateByUser = new Map<string, RosterPrivateListFields>();
  for (const row of privateRows) {
    privateByUser.set(row.user_id, rosterPrivateListFieldsFrom(row));
  }
  for (const row of rosterPlaceholders) {
    if (privateByUser.has(row.user_id)) continue;
    privateByUser.set(row.user_id, rosterPrivateListFieldsFrom(row));
  }

  return [...clubMembers]
    .map((m) => {
      const priv = privateByUser.get(m.user_id);
      return {
        user_id: m.user_id,
        name: m.name,
        is_placeholder: placeholders.has(m.user_id),
        birth_year: priv?.birth_year ?? null,
        gender: priv?.gender ?? null,
        joined_year: priv?.joined_year ?? null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export function rosterDirectoryCounts(rows: readonly RosterDirectoryMember[]) {
  let notJoined = 0;
  for (const row of rows) {
    if (row.is_placeholder) notJoined += 1;
  }
  return {
    total: rows.length,
    joined: rows.length - notJoined,
    notJoined,
  };
}

export function filterRosterDirectory(
  rows: readonly RosterDirectoryMember[],
  opts: { membership: RosterMembershipFilter; genderMissingOnly: boolean },
): RosterDirectoryMember[] {
  return rows.filter((row) => {
    if (opts.membership === 'joined' && row.is_placeholder) return false;
    if (opts.membership === 'not_joined' && !row.is_placeholder) return false;
    if (opts.genderMissingOnly && row.gender != null) return false;
    return true;
  });
}

/** 목록 인라인 메타: 출생연도 · 성별 · 가입연도 */
export function rosterRowMeta(
  row: Pick<RosterDirectoryMember, 'birth_year' | 'gender' | 'joined_year'>,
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

export function applyRosterPrivateFields<T extends RosterPrivateListFields>(
  row: T,
  fields: RosterPrivateListFields,
): T {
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
