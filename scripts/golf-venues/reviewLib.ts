// 운영팀 골프장 작업 도우미 (FR-B29 ②⑤, T-049a). 네트워크 없이 테스트할 수 있는 부분만.

export type CourseSpec = { name: string; holes: 9 | 18; par: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(s: string | undefined): s is string {
  return !!s && UUID.test(s);
}

/** '레이크:9:36,밸리:9:36,전체:18' → 코스 목록. 파를 빼면 9홀 36·18홀 72. 규칙은 DB golf_course_valid와 같다 */
export function parseCourseSpec(spec: string): CourseSpec[] {
  const out: CourseSpec[] = [];
  for (const part of spec.split(",").map((p) => p.trim()).filter(Boolean)) {
    const [rawName, rawHoles, rawPar] = part.split(":").map((s) => s.trim());
    const name = rawName ?? "";
    const holes = Number(rawHoles);
    if (holes !== 9 && holes !== 18) throw new Error(`홀은 9 또는 18: ${part}`);
    const par = rawPar ? Number(rawPar) : holes === 9 ? 36 : 72;
    const [min, max] = holes === 9 ? [27, 45] : [54, 80];
    if (name.length < 1 || name.length > 20) throw new Error(`코스 이름은 1–20자: ${part}`);
    if (!Number.isInteger(par) || par < min || par > max) throw new Error(`파 범위 밖: ${part}`);
    if (out.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error(`같은 이름: ${name}`);
    out.push({ name, holes, par });
  }
  if (out.length === 0) throw new Error("코스가 없어요");
  return out;
}

export type PendingSuggestion = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  created_at: string;
  venue: { name: string } | null;
};

/** 같은 hole_pars 제안을 묶어 보여줄 때 쓰는 키 (course_id + hole_pars JSON) */
export function holeParsGroupKey(s: PendingSuggestion): string | null {
  if (s.kind !== "hole_pars") return null;
  const courseId = typeof s.payload.course_id === "string" ? s.payload.course_id : "";
  const pars = s.payload.hole_pars;
  return `${courseId}|${JSON.stringify(pars ?? null)}`;
}

/** pending hole_pars를 course_id+값으로 묶는다. 그 외 kind는 단독 그룹 */
export function groupPendingSuggestions(items: PendingSuggestion[]): PendingSuggestion[][] {
  const groups: PendingSuggestion[][] = [];
  const holeParsIndex = new Map<string, number>();
  for (const s of items) {
    const key = holeParsGroupKey(s);
    if (key == null) {
      groups.push([s]);
      continue;
    }
    const idx = holeParsIndex.get(key);
    if (idx == null) {
      holeParsIndex.set(key, groups.length);
      groups.push([s]);
    } else {
      groups[idx]!.push(s);
    }
  }
  return groups;
}

/** 제안 한 줄 요약. 개인정보(작성자)는 쓰지 않는다 */
export function describeSuggestion(s: PendingSuggestion): string {
  const p = s.payload;
  const what =
    s.kind === "add_course"
      ? `코스 추가 ${String(p.name)} ${String(p.holes)}홀 파${String(p.par)}`
      : s.kind === "rename"
        ? `이름 ${String(p.from)} → ${String(p.name)}`
        : s.kind === "par"
          ? `파 ${String(p.from)} → ${String(p.par)}`
          : s.kind === "hole_pars"
            ? `홀 파 ${JSON.stringify(p.from ?? null)} → ${JSON.stringify(p.hole_pars ?? null)}`
            : s.kind === "archive"
              ? `코스 닫기 ${String(p.name)}`
              : s.kind === "close_venue"
                ? "폐업"
                : `골프장 정보 ${JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => k !== "note")))}`;
  const note = typeof p.note === "string" ? ` (메모: ${p.note})` : "";
  return `${s.id}  ${s.created_at.slice(0, 10)}  ${s.venue?.name ?? "?"}  ${what}${note}`;
}

/** 미리 입력할 코스를 SQL로 (키 없이 SQL 편집기·MCP execute_sql). 이미 코스가 있으면 아무것도 넣지 않는다 */
export function coursesSql(venueId: string, courses: CourseSpec[]): string {
  if (!isUuid(venueId)) throw new Error("골프장 id(uuid)가 필요해요");
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const values = courses
    .map((c, i) => `(${q(venueId)}::uuid, ${q(c.name)}, ${c.holes}, ${c.par}, ${i}, true)`)
    .join(",\n  ");
  return `insert into public.golf_venue_courses (venue_id, name, holes, par, sort, verified)
select v.* from (values
  ${values}
) as v(venue_id, name, holes, par, sort, verified)
where not exists (
  select 1 from public.golf_venue_courses c where c.venue_id = ${q(venueId)}::uuid and c.status = 'active'
);
update public.golf_venues set verified = true where id = ${q(venueId)}::uuid;
`;
}
