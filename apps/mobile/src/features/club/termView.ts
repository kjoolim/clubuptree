import type { ClubTerm, ClubTitle } from "./termsApi";

export type Translate = (key: string, options?: Record<string, unknown>) => string;

/** '2026-01-01' → '2026.1.1' */
export function shortDate(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${y}.${Number(m)}.${Number(d)}`;
}

export function termPeriod(term: Pick<ClubTerm, "starts_on" | "ends_on">, t: Translate): string {
  const from = shortDate(term.starts_on);
  return term.ends_on
    ? t("terms.period", { from, to: shortDate(term.ends_on) })
    : t("terms.periodOpen", { from });
}

const STATUS_KEY = { active: "terms.current", planned: "terms.planned", closed: "terms.closed" };

export function termStatusLabel(term: Pick<ClubTerm, "status">, t: Translate): string {
  return t(STATUS_KEY[term.status]);
}

/** 처음 보여 줄 임기: 지금 임기 → 다음 임기 → 가장 최근 임기 */
export function initialTerm(terms: ClubTerm[]): ClubTerm | null {
  return (
    terms.find((x) => x.status === "active") ??
    terms.find((x) => x.status === "planned") ??
    terms[0] ??
    null
  );
}

export function activeTitles(titles: ClubTitle[]): ClubTitle[] {
  return titles.filter((x) => !x.archived_at);
}

/** 한 칸 위(-1)·아래(+1)로 옮긴 id 순서. 끝이면 null */
export function moveTitle(ids: string[], id: string, delta: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

export function titleRoleLabel(title: Pick<ClubTitle, "role" | "is_owner">, t: Translate): string {
  if (title.is_owner) return t("titles.ownerFixed");
  return t(title.role === "member" ? "titles.roleMember" : "titles.roleAdmin");
}

export type OfficerDraft = { user_id: string; title_id: string };

/** 서버 set_term_officers 규칙과 같다: 회장 직책은 1명 이하, 지금 임기는 정확히 1명 */
export function officersValid(
  officers: OfficerDraft[],
  titles: ClubTitle[],
  status: ClubTerm["status"] | "new",
): boolean {
  const ownerIds = new Set(titles.filter((x) => x.is_owner).map((x) => x.id));
  const owners = officers.filter((o) => ownerIds.has(o.title_id)).length;
  return status === "active" ? owners === 1 : owners <= 1;
}

/** 서버 규칙: 지금 임기 회장 직책은 클럽 회장(앱 Owner)만. 다음 임기는 누구나 적어 둘 수 있다 */
export function presidentIsOwner(
  officers: OfficerDraft[],
  titles: ClubTitle[],
  status: ClubTerm["status"] | "new",
  ownerUserIds: string[],
): boolean {
  if (status !== "active") return true;
  const ownerIds = new Set(titles.filter((x) => x.is_owner).map((x) => x.id));
  return officers
    .filter((o) => ownerIds.has(o.title_id))
    .every((o) => ownerUserIds.includes(o.user_id));
}
