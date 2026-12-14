// 홀 파·핸디 마스터 시드 (CLU-177). GolfPass 스코어카드 기준.
// golf_name_norm으로 골프장을 찾고, 없으면 건너뛰고 stderr에 남긴다. 테스트A/B 등 다른 코스는 건드리지 않는다.
//
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/golf-venues/seed-hole-master.ts
//   node scripts/golf-venues/seed-hole-master.ts --sql   # 키 없이 SQL만 stdout
//
// 값은 로그·커밋에 남기지 않는다.

const SOURCE = "golfpass:2026-12-15";
const CHECKED_AT = "2026-12-15T00:00:00Z";

/** 세종레이캐슬(레이캐슬 골프&리조트) 9홀×3. 핸디캡 순서는 18홀 조합 SI 참고값 */
const RAYCASTLE = {
  nameHints: ["세종레이캐슬", "레이캐슬"],
  courses: [
    {
      name: "세종",
      sort: 0,
      hole_pars: [4, 5, 3, 4, 5, 4, 4, 3, 4],
      hole_handicaps: [17, 1, 5, 7, 3, 9, 13, 15, 11],
    },
    {
      name: "레이",
      sort: 1,
      hole_pars: [4, 4, 5, 4, 3, 5, 4, 3, 4],
      hole_handicaps: [18, 2, 10, 4, 12, 14, 8, 6, 16],
    },
    {
      name: "캐슬",
      sort: 2,
      hole_pars: [4, 4, 3, 5, 4, 3, 4, 4, 5],
      hole_handicaps: [17, 13, 9, 1, 11, 15, 7, 5, 3],
    },
  ],
} as const;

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

function seedSql(): string {
  const hints = RAYCASTLE.nameHints.map((h) => `'${h}'`).join(", ");
  const courseValues = RAYCASTLE.courses
    .map((c) => {
      const pars = `array[${c.hole_pars.join(",")}]::int[]`;
      const hcs = `array[${c.hole_handicaps.join(",")}]::int[]`;
      return `(v_venue_id, '${c.name}', 9, 36, ${pars}, ${hcs}, ${c.sort}, 'active', true, '${SOURCE}', '${CHECKED_AT}'::timestamptz)`;
    })
    .join(",\n    ");

  return `-- CLU-177 hole master seed (Raycastle). Skip if venue missing.
do $$
declare
  v_venue_id uuid;
  v_name text;
begin
  select v.id, v.name into v_venue_id, v_name
  from public.golf_venues v
  where v.kind = 'field' and v.status = 'open'
    and (
      v.name_norm in (${hints})
      or v.name_norm like '%세종레이캐슬%'
      or v.name_norm like '%레이캐슬%'
    )
  order by
    case
      when v.name_norm = '세종레이캐슬' then 0
      when v.name_norm = '레이캐슬' then 1
      when v.sido is not null and v.sido like '세종%' then 2
      else 3
    end,
    v.updated_at desc
  limit 1;

  if v_venue_id is null then
    raise notice 'golf hole seed: venue not found — skipped';
    return;
  end if;

  raise notice 'golf hole seed: matched % (%)', v_venue_id, v_name;

  insert into public.golf_venue_courses (
    venue_id, name, holes, par, hole_pars, hole_handicaps, sort,
    status, verified, source, source_checked_at
  ) values
    ${courseValues}
  on conflict (venue_id, name) do update
    set holes = 9, par = 36,
        hole_pars = excluded.hole_pars,
        hole_handicaps = excluded.hole_handicaps,
        sort = excluded.sort, status = 'active', verified = true,
        source = excluded.source, source_checked_at = excluded.source_checked_at
  where public.golf_venue_courses.name in ('세종', '레이', '캐슬');

  update public.golf_venues
  set verified = true, holes_total = coalesce(holes_total, 27)
  where id = v_venue_id;
end;
$$;
`;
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

async function seedViaRest() {
  const venues = (await (
    await rest(
      "golf_venues?kind=eq.field&status=eq.open&select=id,name,name_norm,sido,updated_at&order=updated_at.desc",
    )
  ).json()) as { id: string; name: string; name_norm: string; sido: string | null }[];

  const scored = venues
    .map((v) => {
      const n = v.name_norm || golfNameNorm(v.name);
      let rank = 99;
      if (n === "세종레이캐슬") rank = 0;
      else if (n === "레이캐슬") rank = 1;
      else if (v.sido?.startsWith("세종") && n.includes("레이캐슬")) rank = 2;
      else if (n.includes("세종레이캐슬") || n.includes("레이캐슬")) rank = 3;
      return { ...v, rank };
    })
    .filter((v) => v.rank < 99)
    .sort((a, b) => a.rank - b.rank);

  const venue = scored[0];
  if (!venue) {
    console.error("golf hole seed: venue not found (세종레이캐슬/레이캐슬) — skipped");
    return;
  }
  console.error(`golf hole seed: matched ${venue.id} (${venue.name})`);

  for (const c of RAYCASTLE.courses) {
    const existing = (await (
      await rest(
        `golf_venue_courses?venue_id=eq.${venue.id}&name=eq.${encodeURIComponent(c.name)}&select=id`,
      )
    ).json()) as { id: string }[];

    const body = {
      venue_id: venue.id,
      name: c.name,
      holes: 9,
      par: 36,
      hole_pars: [...c.hole_pars],
      hole_handicaps: [...c.hole_handicaps],
      sort: c.sort,
      status: "active",
      verified: true,
      source: SOURCE,
      source_checked_at: CHECKED_AT,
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

  await rest(`golf_venues?id=eq.${venue.id}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ verified: true, holes_total: 27 }),
  });

  console.log(JSON.stringify({ venueId: venue.id, courses: RAYCASTLE.courses.length, source: SOURCE }));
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
