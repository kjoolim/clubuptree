// 운영팀 골프장 작업 (FR-B29, T-049a). 1차는 이 스크립트로, 관리 화면은 P1. 사용법은 README.md
//
//   node scripts/golf-venues/review.ts list                       # 확인 기다리는 제안·확인 전 골프장
//   node scripts/golf-venues/review.ts approve <제안 id>           # 승인 → 반영 + 확인됨
//   node scripts/golf-venues/review.ts reject <제안 id>
//   node scripts/golf-venues/review.ts verify <골프장 id>          # 직접 추가·등록된 골프장과 코스를 확인됨으로
//   node scripts/golf-venues/review.ts courses <골프장 id> '레이크:9:36,밸리:9:36' [--sql]  # 코스 미리 입력
//
// 환경 변수: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY — 값은 로그에 쓰지 않는다. --sql은 키 없이 SQL만 출력.

import {
  coursesSql,
  describeSuggestion,
  groupPendingSuggestions,
  isUuid,
  parseCourseSpec,
  type PendingSuggestion,
} from "./reviewLib.ts";

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY가 필요해요");
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path.split("?")[0]} → ${res.status} ${await res.text()}`);
  return res;
}

async function list() {
  const pending = (await (
    await rest(
      "golf_course_suggestions?status=eq.pending&select=id,kind,payload,created_at,venue:golf_venues(name)&order=created_at",
    )
  ).json()) as PendingSuggestion[];
  console.log(`확인 기다리는 제안 ${pending.length}건`);
  for (const group of groupPendingSuggestions(pending)) {
    if (group.length > 1 && group[0]!.kind === "hole_pars") {
      console.log(`  [같은 홀 파 제안 ${group.length}건]`);
      for (const s of group) console.log(`    ${describeSuggestion(s)}`);
    } else {
      for (const s of group) console.log(`  ${describeSuggestion(s)}`);
    }
  }

  const venues = (await (
    await rest("golf_venues?verified=eq.false&status=eq.open&select=id,name,sido,sigungu,source&order=updated_at")
  ).json()) as { id: string; name: string; sido: string | null; sigungu: string | null; source: string }[];
  const courses = (await (
    await rest("golf_venue_courses?verified=eq.false&status=eq.active&select=venue_id,name,holes,par,venue:golf_venues(name)")
  ).json()) as { venue_id: string; name: string; holes: number; par: number; venue: { name: string } | null }[];
  console.log(`확인 전 골프장 ${venues.length}곳`);
  for (const v of venues) console.log(`  ${v.id}  ${v.name}  ${[v.sido, v.sigungu].filter(Boolean).join(" ")}  (${v.source})`);
  console.log(`확인 전 코스 ${courses.length}개`);
  for (const c of courses) console.log(`  ${c.venue_id}  ${c.venue?.name ?? "?"} · ${c.name} ${c.holes}홀 파${c.par}`);
}

async function review(id: string | undefined, approve: boolean) {
  if (!isUuid(id)) throw new Error("제안 id(uuid)가 필요해요");
  await rest("rpc/review_golf_suggestion", {
    method: "POST",
    body: JSON.stringify({ p_suggestion_id: id, p_approve: approve }),
  });
  console.log(JSON.stringify({ id, approved: approve }));
}

async function verify(venueId: string | undefined) {
  if (!isUuid(venueId)) throw new Error("골프장 id(uuid)가 필요해요");
  await rest(`golf_venue_courses?venue_id=eq.${venueId}&status=eq.active`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ verified: true }),
  });
  await rest(`golf_venues?id=eq.${venueId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ verified: true }),
  });
  console.log(JSON.stringify({ venueId, verified: true }));
}

async function addCourses(venueId: string | undefined, spec: string | undefined, sql: boolean) {
  if (!isUuid(venueId) || !spec) throw new Error("사용법: courses <골프장 id> '레이크:9:36,밸리:9:36' [--sql]");
  const courses = parseCourseSpec(spec);
  if (sql) {
    process.stdout.write(coursesSql(venueId, courses));
    return;
  }
  const existing = (await (
    await rest(`golf_venue_courses?venue_id=eq.${venueId}&status=eq.active&select=id`)
  ).json()) as unknown[];
  if (existing.length > 0) {
    console.log(JSON.stringify({ venueId, inserted: 0, skipped: "이미 코스가 있어요. 고칠 때는 제안을 승인하세요" }));
    return;
  }
  await rest("golf_venue_courses", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(courses.map((c, i) => ({ venue_id: venueId, ...c, sort: i, verified: true }))),
  });
  await rest(`golf_venues?id=eq.${venueId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ verified: true }),
  });
  console.log(JSON.stringify({ venueId, inserted: courses.length }));
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2).filter((x) => !x.startsWith("--"));
  const sql = process.argv.includes("--sql");
  if (cmd === "list") return list();
  if (cmd === "approve") return review(a, true);
  if (cmd === "reject") return review(a, false);
  if (cmd === "verify") return verify(a);
  if (cmd === "courses") return addCourses(a, b, sql);
  console.error("사용법: node scripts/golf-venues/review.ts list | approve <id> | reject <id> | verify <골프장 id> | courses <골프장 id> <코스> [--sql]");
  process.exit(2);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
