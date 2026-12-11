// 문체부 '전국 골프장 현황'(data.go.kr 15118920) CSV → golf_venues 행 (FR-B28 ①, 04 §6-2a)
// 같은 골프장이 회원제·대중제로 나뉘어 두 줄이면 한 골프장으로 합친다(홀 합계, 구분은 '회원제·대중제').

export type VenueRow = {
  source: "mcst";
  source_key: string;
  kind: "field";
  name: string;
  sido: string | null;
  sigungu: string | null;
  address: string | null;
  region_code: string | null;
  holes_total: number | null;
  ownership: string | null;
  status: "open";
  verified: true;
};

/** 따옴표·줄바꿈을 지원하는 CSV 파서 */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const REQUIRED = ["지역", "이름", "소재지", "홀", "구분", "행정구역_시도코드", "행정구역_시군구코드", "행정구역_시군구명"];

function clean(v: string | undefined): string | null {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}

const OWNERSHIP_WORD = "(?:비회원제|회원제|대중제)";

/** 이름에 붙은 운영 구분을 뗀다: '레이크우드 골프장(회원제)', '일동레이크대중제골프장' */
export function displayName(name: string): string {
  const out = name
    .replace(new RegExp(`\\s*\\(${OWNERSHIP_WORD}\\)\\s*`, "g"), " ")
    .replace(new RegExp(`${OWNERSHIP_WORD}(?=골프장|골프클럽|$)`), "")
    .replace(/\s+/g, " ")
    .trim();
  return out || name;
}

/** DB golf_name_norm(0069)과 같은 규칙: 같은 시군구에서 이 값이 같으면 같은 골프장 */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^0-9a-z가-힣]/g, "")
    .replace(
      /(컨트리클럽|골프앤리조트|골프앤드리조트|골프리조트|골프클럽|골프장|골프링크스|countryclub|golfclub|golfresort|cc|gc)$/,
      "",
    );
}

export function toVenueRows(rows: string[][]): VenueRow[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const col = new Map(header.map((h, i) => [h.trim(), i]));
  const missing = REQUIRED.filter((h) => !col.has(h));
  if (missing.length) throw new Error(`CSV 머리글이 달라요: ${missing.join(", ")}`);
  const get = (r: string[], h: string) => clean(r[col.get(h)!]);

  const byKey = new Map<string, VenueRow>();
  for (const r of body) {
    const raw = get(r, "이름");
    if (!raw) continue;
    const name = displayName(raw).slice(0, 60);
    const region = get(r, "행정구역_시군구코드") ?? get(r, "행정구역_시도코드") ?? get(r, "지역") ?? "-";
    const key = `${region}:${nameKey(name) || name}`;
    const holesRaw = Number(get(r, "홀"));
    const holes = Number.isInteger(holesRaw) && holesRaw >= 1 && holesRaw <= 99 ? holesRaw : null;
    const ownership = get(r, "구분");
    const prev = byKey.get(key);
    if (prev) {
      prev.holes_total =
        prev.holes_total === null && holes === null
          ? null
          : Math.min(99, (prev.holes_total ?? 0) + (holes ?? 0));
      if (ownership && !(prev.ownership ?? "").split("·").includes(ownership)) {
        prev.ownership = prev.ownership ? `${prev.ownership}·${ownership}` : ownership;
      }
      continue;
    }
    byKey.set(key, {
      source: "mcst",
      source_key: key,
      kind: "field",
      name,
      sido: get(r, "지역"),
      sigungu: get(r, "행정구역_시군구명"),
      address: get(r, "소재지"),
      region_code: get(r, "행정구역_시군구코드"),
      holes_total: holes,
      ownership,
      status: "open",
      verified: true,
    });
  }
  return [...byKey.values()];
}

/** 이미 들어간 값과 비교해 새로 넣을 것·바꿀 것만 고른다 (멱등) */
export const UPDATABLE = ["sido", "sigungu", "address", "region_code", "holes_total", "ownership"] as const;
export type Existing = { source_key: string } & Pick<VenueRow, (typeof UPDATABLE)[number]>;

export function diffVenues(
  rows: VenueRow[],
  existing: Existing[],
): { insert: VenueRow[]; update: VenueRow[]; unchanged: number } {
  const have = new Map(existing.map((e) => [e.source_key, e]));
  const insert: VenueRow[] = [];
  const update: VenueRow[] = [];
  let unchanged = 0;
  for (const row of rows) {
    const old = have.get(row.source_key);
    if (!old) insert.push(row);
    else if (UPDATABLE.some((k) => (old[k] ?? null) !== (row[k] ?? null))) update.push(row);
    else unchanged++;
  }
  return { insert, update, unchanged };
}

function lit(v: string | number | boolean | null): string {
  if (v === null) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return `'${v.replace(/'/g, "''")}'`;
}

/**
 * service role 키 없이 SQL 편집기·MCP execute_sql로 넣을 때 쓰는 멱등 SQL.
 * 결과 한 줄: inserted·updated·unchanged 건수
 */
export function toUpsertSql(rows: VenueRow[]): string {
  const values = rows
    .map(
      (r) =>
        `  (${[
          r.source_key,
          r.name,
          r.sido,
          r.sigungu,
          r.address,
          r.region_code,
          r.holes_total,
          r.ownership,
        ]
          .map(lit)
          .join(", ")})`,
    )
    .join(",\n");
  return `-- scripts/golf-venues/import-mcst.ts --sql (${rows.length}건)
with src (source_key, name, sido, sigungu, address, region_code, holes_total, ownership) as (
  values
${values}
),
up as (
  insert into public.golf_venues as v
    (source, source_key, kind, name, sido, sigungu, address, region_code, holes_total, ownership, status, verified)
  select 'mcst', s.source_key, 'field', s.name, s.sido, s.sigungu, s.address, s.region_code,
         s.holes_total::int, s.ownership, 'open', true
  from src s
  on conflict (source, source_key) do update
    set sido = excluded.sido, sigungu = excluded.sigungu, address = excluded.address,
        region_code = excluded.region_code, holes_total = excluded.holes_total, ownership = excluded.ownership
    where (v.sido, v.sigungu, v.address, v.region_code, v.holes_total, v.ownership)
      is distinct from (excluded.sido, excluded.sigungu, excluded.address, excluded.region_code, excluded.holes_total, excluded.ownership)
  returning (xmax = 0) as inserted
)
select
  count(*) filter (where inserted) as inserted,
  count(*) filter (where not inserted) as updated,
  ${rows.length} - count(*) as unchanged
from up;
`;
}
