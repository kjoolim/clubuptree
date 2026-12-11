// 문체부 '전국 골프장 현황' CSV → golf_venues (service role, 멱등). 사용법은 README.md
//
//   node scripts/golf-venues/import-mcst.ts <csv> [--dry-run]   # REST(service role)로 넣기
//   node scripts/golf-venues/import-mcst.ts <csv> --sql > out.sql  # SQL로 출력(키 없이 SQL 편집기·MCP)
//
// 환경 변수(REST 모드): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY — 값은 로그에 쓰지 않는다.

import { readFileSync } from "node:fs";

import {
  diffVenues,
  formatImportStats,
  importFromCsv,
  parseCsv,
  toUpsertSql,
  UPDATABLE,
  type Existing,
  type VenueRow,
} from "./mcst.ts";

const BATCH = 200;

function decode(buf: Buffer): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  // 예전 파일은 CP949(EUC-KR)로 올라오기도 한다
  return utf8.includes("\uFFFD") ? new TextDecoder("euc-kr").decode(buf) : utf8;
}

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY가 필요해요 (--sql은 필요 없음)");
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

async function loadExisting(): Promise<Existing[]> {
  const out: Existing[] = [];
  const select = ["source_key", ...UPDATABLE].join(",");
  for (let from = 0; ; from += 1000) {
    const res = await rest(`golf_venues?source=eq.mcst&select=${select}&order=source_key`, {
      headers: { Range: `${from}-${from + 999}` },
    });
    const page = (await res.json()) as Existing[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

async function insertRows(rows: VenueRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += BATCH) {
    await rest("golf_venues?on_conflict=source,source_key", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(rows.slice(i, i + BATCH)),
    });
  }
}

// 이름·상태·확인 여부는 건드리지 않고 원본에서 오는 값만 고친다(폐업 반영은 행안부 동기화 몫)
async function updateRows(rows: VenueRow[]): Promise<void> {
  for (const row of rows) {
    const patch = Object.fromEntries(UPDATABLE.map((k) => [k, row[k]]));
    await rest(`golf_venues?source=eq.mcst&source_key=eq.${encodeURIComponent(row.source_key)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(patch),
    });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("사용법: node scripts/golf-venues/import-mcst.ts <csv> [--dry-run | --sql]");
    process.exit(2);
  }
  const { venues: rows, stats } = importFromCsv(parseCsv(decode(readFileSync(file))));
  // 사유 요약은 stderr — --sql stdout은 SQL만 나와야 한다
  console.error(formatImportStats(stats));
  if (args.includes("--sql")) {
    process.stdout.write(toUpsertSql(rows));
    return;
  }
  const csvSummary = {
    csvBodyRows: stats.bodyRows,
    skippedEmptyName: stats.skippedEmptyName,
    mergedSameVenue: stats.mergedSameVenue,
    rows: rows.length,
  };
  // 키 없이 --dry-run이면 CSV 합치기 결과만 보여 준다
  if (
    args.includes("--dry-run") &&
    (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)
  ) {
    console.log(JSON.stringify({ ...csvSummary, dryRun: true, dbCompare: false }));
    return;
  }
  const { insert, update, unchanged } = diffVenues(rows, await loadExisting());
  if (!args.includes("--dry-run")) {
    await insertRows(insert);
    await updateRows(update);
  }
  console.log(
    JSON.stringify({
      ...csvSummary,
      inserted: insert.length,
      updated: update.length,
      unchanged,
      dryRun: args.includes("--dry-run"),
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
