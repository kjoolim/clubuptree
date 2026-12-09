/**
 * Emit pgTAP assertions from packages/core/fixtures/awards-assign.json
 * so Vitest and SQL share one source of truth.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(
  fs.readFileSync(path.join(root, 'packages/core/fixtures/awards-assign.json'), 'utf8'),
);

function sqlLiteral(value) {
  return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
}

function buildTypes(c) {
  return [
    ...fixture.stdTypes.map((t) => {
      const typeDedupe = c.typeDedupe?.[t.id] ?? { ...(c.dedupe ?? {}) };
      return { ...t, dedupe: typeDedupe };
    }),
    ...(c.extraTypes ?? []),
  ];
}

function buildInput(c) {
  const net =
    c.netStandingsSlice != null
      ? fixture.netStandings.slice(0, c.netStandingsSlice)
      : fixture.netStandings;
  return {
    event_date: fixture.eventDate,
    award_types: buildTypes(c),
    gross_standings: fixture.grossStandings,
    net_standings: net,
    stats: {},
    history: c.history ?? [],
    manual: c.manual ?? [],
  };
}

function assignExpr(input) {
  return `public._awards_assign(${sqlLiteral(input)})`;
}

const lines = [];
lines.push('-- AUTO-GENERATED from packages/core/fixtures/awards-assign.json — do not edit by hand');
lines.push('-- Regenerate: node scripts/gen-awards-pgtap.mjs');
lines.push('begin;');
lines.push('create extension if not exists pgtap with schema extensions;');
lines.push('select plan(1);');
lines.push('');

let assertions = 0;

for (const c of fixture.cases) {
  const input = buildInput(c);
  const expr = assignExpr(input);

  if (c.idempotent) {
    lines.push(`select is(${expr}, ${expr}, '${c.id} idempotent');`);
    assertions += 1;
    lines.push('');
    continue;
  }

  if (c.expectUsers) {
    for (const [awardId, userId] of Object.entries(c.expectUsers)) {
      const expected = userId == null ? 'null' : `'${userId}'`;
      lines.push(`select is(`);
      lines.push(
        `  (select a->>'user_id' from jsonb_array_elements(${expr}) a where a->>'award_type_id' = '${awardId}' limit 1),`,
      );
      lines.push(`  ${expected},`);
      lines.push(`  '${c.id} ${awardId}'`);
      lines.push(`);`);
      assertions += 1;
    }
  }

  if (c.expectDistinctNet) {
    lines.push(`select is(`);
    lines.push(`  (`);
    lines.push(`    select count(distinct a->>'user_id')`);
    lines.push(`    from jsonb_array_elements(${expr}) a`);
    lines.push(`    where a->>'award_type_id' in ('net1','net2','net3')`);
    lines.push(`  )::int,`);
    lines.push(`  3,`);
    lines.push(`  '${c.id} distinct net winners'`);
    lines.push(`);`);
    assertions += 1;
  }

  if (c.expectNotUser) {
    lines.push(`select isnt(`);
    lines.push(
      `  (select a->>'user_id' from jsonb_array_elements(${expr}) a where a->>'award_type_id' = '${c.expectNotUser.award}' limit 1),`,
    );
    lines.push(`  '${c.expectNotUser.user_id}',`);
    lines.push(`  '${c.id} not ${c.expectNotUser.user_id}'`);
    lines.push(`);`);
    assertions += 1;
  }

  if (c.expectEmpty) {
    lines.push(`select ok(`);
    lines.push(
      `  coalesce((select (a->'basis'->>'empty')::boolean from jsonb_array_elements(${expr}) a where a->>'award_type_id' = '${c.expectEmpty}' limit 1), false),`,
    );
    lines.push(`  '${c.id} empty basis'`);
    lines.push(`);`);
    assertions += 1;
  }

  if (c.expectWarning) {
    lines.push(`select ok(`);
    lines.push(
      `  coalesce(jsonb_array_length((select a->'warnings' from jsonb_array_elements(${expr}) a where a->>'award_type_id' = '${c.expectWarning}' limit 1)), 0) > 0,`,
    );
    lines.push(`  '${c.id} warning'`);
    lines.push(`);`);
    assertions += 1;
  }

  if (c.expectSkip) {
    const s = c.expectSkip;
    lines.push(`select ok(`);
    lines.push(`  exists (`);
    lines.push(`    select 1`);
    lines.push(`    from jsonb_array_elements(${expr}) a,`);
    lines.push(`         jsonb_array_elements(coalesce(a->'skipped','[]'::jsonb)) sk`);
    lines.push(`    where a->>'award_type_id' = '${s.award}'`);
    lines.push(`      and sk->>'user_id' = '${s.user_id}'`);
    lines.push(`      and sk->>'reason' = '${s.reason}'`);
    lines.push(`  ),`);
    lines.push(`  '${c.id} skip ${s.user_id}'`);
    lines.push(`);`);
    assertions += 1;
  }

  lines.push('');
}

assertions += 1;
lines.push("select is(true, true, 'fixture source packages/core/fixtures/awards-assign.json');");
lines.push('select * from finish();');
lines.push('rollback;');
lines.push('');

const out = lines.join('\n').replace(/select plan\(\d+\);/, `select plan(${assertions});`);
const outPath = path.join(root, 'supabase/tests/0053_awards_assign_vectors.test.sql');
fs.writeFileSync(outPath, out);
console.log('wrote', outPath, 'plan', assertions);
