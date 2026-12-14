// 홀 파·핸디 마스터 시드 (CLU-177). GolfPass 등 공개 스코어카드.
// golf_name_norm으로 골프장을 찾고, 없으면 건너뛰고 stderr에 남긴다. 테스트A/B 등 다른 코스는 건드리지 않는다.
//
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/golf-venues/seed-hole-master.ts
//   node scripts/golf-venues/seed-hole-master.ts --sql   # 키 없이 SQL만 stdout
//
// 값은 로그·커밋에 남기지 않는다.

const GOLF_PASS = "golfpass:2026-12-15";

type CourseSeed = {
  name: string;
  sort: number;
  hole_pars: number[] | null;
  hole_handicaps?: number[] | null;
  verified: boolean;
  hole_source: string | null;
  hole_confidence: "official" | "cross_checked" | "single_source" | null;
};

type VenueSeed = {
  label: string;
  norms: string[];
  holesTotalHint: number;
  courses: CourseSeed[];
};

const SEEDS: VenueSeed[] = [
  {
    label: "세종레이캐슬",
    norms: ["세종레이캐슬", "레이캐슬"],
    holesTotalHint: 27,
    courses: [
      {
        name: "세종",
        sort: 0,
        hole_pars: [4, 5, 3, 4, 5, 4, 4, 3, 4],
        hole_handicaps: [17, 1, 5, 7, 3, 9, 13, 15, 11],
        verified: true,
        hole_source: GOLF_PASS,
        hole_confidence: "cross_checked",
      },
      {
        name: "레이",
        sort: 1,
        hole_pars: [4, 4, 5, 4, 3, 5, 4, 3, 4],
        hole_handicaps: [18, 2, 10, 4, 12, 14, 8, 6, 16],
        verified: true,
        hole_source: GOLF_PASS,
        hole_confidence: "cross_checked",
      },
      {
        name: "캐슬",
        sort: 2,
        hole_pars: [4, 4, 3, 5, 4, 3, 4, 4, 5],
        hole_handicaps: [17, 13, 9, 1, 11, 15, 7, 5, 3],
        verified: true,
        hole_source: GOLF_PASS,
        hole_confidence: "cross_checked",
      },
    ],
  },
  {
    label: "스프링힐스",
    norms: ["스프링힐스"],
    holesTotalHint: 9,
    courses: [
      {
        name: "전체",
        sort: 0,
        hole_pars: [4, 4, 4, 3, 5, 5, 4, 3, 4],
        verified: false,
        hole_source: GOLF_PASS,
        hole_confidence: "single_source",
      },
    ],
  },
  {
    label: "아도니스",
    norms: ["아도니스"],
    holesTotalHint: 36,
    courses: [
      {
        name: "중",
        sort: 0,
        hole_pars: [4, 4, 3, 4, 5, 4, 4, 3, 5],
        verified: false,
        hole_source: GOLF_PASS,
        hole_confidence: "single_source",
      },
      // 동·서·대중: 공개 자료가 엇갈려 이름만 (hole_pars null)
      { name: "동", sort: 1, hole_pars: null, verified: false, hole_source: null, hole_confidence: null },
      { name: "서", sort: 2, hole_pars: null, verified: false, hole_source: null, hole_confidence: null },
      { name: "대중", sort: 3, hole_pars: null, verified: false, hole_source: null, hole_confidence: null },
    ],
  },
];

function golfNameNorm(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^0-9a-z가-힣]/g, "")
    .replace(
      /(컨트리클럽|골프앤리조트|골프앤드리조트|골프리조트|골프클럽|골프장|골프링크스|countryclub|golfclub|golfresort|cc|gc)$/,
      "",
    );
}

function sqlArray(nums: number[] | null | undefined): string {
  if (nums == null) return "null";
  return `array[${nums.join(",")}]::int[]`;
}

function sqlText(s: string | null): string {
  if (s == null) return "null";
  return `'${s.replace(/'/g, "''")}'`;
}

function seedSql(): string {
  const blocks = SEEDS.map((seed) => {
    const norms = seed.norms.map((n) => `'${n}'`).join(", ");
    const values = seed.courses
      .map((c) => {
        return `(v_venue_id, ${sqlText(c.name)}, 9, 36, ${sqlArray(c.hole_pars)}, ${sqlArray(c.hole_handicaps ?? null)}, ${c.sort}, 'active', ${c.verified}, ${sqlText(c.hole_source)}, ${sqlText(c.hole_confidence)})`;
      })
      .join(",\n      ");
    const names = seed.courses.map((c) => sqlText(c.name)).join(", ");
    return `-- ${seed.label}
do $$
declare
  v_venue_id uuid;
  v_name text;
begin
  select v.id, v.name into v_venue_id, v_name
  from public.golf_venues v
  where v.kind = 'field' and v.status = 'open'
    and (
      v.name_norm in (${norms})
      or exists (select 1 from unnest(array[${norms}]::text[]) n where v.name_norm like '%'||n||'%')
    )
  order by case when v.name_norm in (${norms}) then 0 else 1 end, v.updated_at desc
  limit 1;
  if v_venue_id is null then
    raise notice 'golf hole seed: venue not found (${seed.label}) — skipped';
    return;
  end if;
  raise notice 'golf hole seed: matched % (%)', v_venue_id, v_name;
  insert into public.golf_venue_courses (
    venue_id, name, holes, par, hole_pars, hole_handicaps, sort,
    status, verified, hole_source, hole_confidence
  ) values
      ${values}
  on conflict (venue_id, name) do update
    set holes = 9, par = 36,
        hole_pars = excluded.hole_pars,
        hole_handicaps = excluded.hole_handicaps,
        sort = excluded.sort, status = 'active',
        verified = excluded.verified,
        hole_source = excluded.hole_source,
        hole_confidence = excluded.hole_confidence
  where public.golf_venue_courses.name in (${names});
  update public.golf_venues
  set holes_total = coalesce(holes_total, ${seed.holesTotalHint})
    ${seed.courses.some((c) => c.verified) ? ", verified = true" : ""}
  where id = v_venue_id;
end;
$$;
`;
  });
  return `-- CLU-177 hole master seed\n${blocks.join("\n")}`;
}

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
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path.split("?")[0]} → ${res.status} ${await res.text()}`);
  return res;
}

function pickVenue(
  venues: { id: string; name: string; name_norm: string; sido: string | null }[],
  norms: string[],
) {
  const scored = venues
    .map((v) => {
      const n = v.name_norm || golfNameNorm(v.name);
      let rank = 99;
      if (norms.includes(n)) rank = 0;
      else if (norms.some((x) => n.includes(x))) rank = 1;
      return { ...v, rank };
    })
    .filter((v) => v.rank < 99)
    .sort((a, b) => a.rank - b.rank);
  return scored[0] ?? null;
}

async function seedViaRest() {
  const venues = (await (
    await rest(
      "golf_venues?kind=eq.field&status=eq.open&select=id,name,name_norm,sido,updated_at&order=updated_at.desc",
    )
  ).json()) as { id: string; name: string; name_norm: string; sido: string | null }[];

  const summary: { label: string; venueId: string | null; courses: number }[] = [];

  for (const seed of SEEDS) {
    const venue = pickVenue(venues, seed.norms);
    if (!venue) {
      console.error(`golf hole seed: venue not found (${seed.label}) — skipped`);
      summary.push({ label: seed.label, venueId: null, courses: 0 });
      continue;
    }
    console.error(`golf hole seed: matched ${venue.id} (${venue.name})`);

    for (const c of seed.courses) {
      const existing = (await (
        await rest(
          `golf_venue_courses?venue_id=eq.${venue.id}&name=eq.${encodeURIComponent(c.name)}&select=id,verified`,
        )
      ).json()) as { id: string; verified: boolean }[];

      // 아도니스 동·서·대중: 이미 verified면 덮지 않음
      if (c.hole_pars == null && existing[0]?.verified) continue;

      const body = {
        venue_id: venue.id,
        name: c.name,
        holes: 9,
        par: 36,
        hole_pars: c.hole_pars,
        hole_handicaps: c.hole_handicaps ?? null,
        sort: c.sort,
        status: "active",
        verified: c.verified,
        hole_source: c.hole_source,
        hole_confidence: c.hole_confidence,
      };

      if (existing[0]) {
        await rest(`golf_venue_courses?id=eq.${existing[0].id}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify(body),
        });
      } else {
        await rest("golf_venue_courses", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify(body),
        });
      }
    }

    const venuePatch: Record<string, unknown> = {
      holes_total: seed.holesTotalHint,
    };
    if (seed.courses.some((c) => c.verified)) venuePatch.verified = true;
    await rest(`golf_venues?id=eq.${venue.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(venuePatch),
    });

    summary.push({ label: seed.label, venueId: venue.id, courses: seed.courses.length });
  }

  console.log(JSON.stringify({ summary }));
}

async function main() {
  if (process.argv.includes("--sql")) {
    process.stdout.write(seedSql());
    return;
  }
  await seedViaRest();
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
