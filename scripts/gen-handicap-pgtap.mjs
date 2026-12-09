/**
 * Emit pgTAP assertions from packages/core/fixtures/handicap-policy.json
 * so Vitest and SQL share one source of truth.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(
  fs.readFileSync(path.join(root, 'packages/core/fixtures/handicap-policy.json'), 'utf8'),
);

const stdById = Object.fromEntries(fixture.stdRules.map((r) => [r.id, r]));

function resolveRules(policy) {
  return [...(policy.rules ?? []).map((id) => stdById[id]), ...(policy.extraRules ?? [])];
}

function memberJson(m) {
  if (m.omitBirth) {
    return {
      club_handicap_screen: m.clubHandicapScreen ?? fixture.baseHandicap,
      gender: m.gender ?? 'male',
      tags: m.tags ?? [],
    };
  }
  if (m.birthYear != null) {
    return {
      club_handicap_screen: fixture.baseHandicap,
      birth_year: m.birthYear,
      birth_month: m.birthMonth ?? 6,
      birth_day: m.birthDay ?? 15,
      gender: m.gender ?? 'male',
      tags: m.tags ?? [],
    };
  }
  const age = m.age ?? 55;
  return {
    club_handicap_screen: m.clubHandicapScreen ?? fixture.baseHandicap,
    birth_year: 2025 - age,
    birth_month: 6,
    birth_day: 15,
    gender: m.gender ?? 'male',
    tags: m.tags ?? [],
  };
}

function policyJson(policy) {
  return {
    base: 'club_screen',
    combine: policy.combine ?? 'best_one',
    min_value: 0,
    max_value: 36,
    rounding: 'round',
    age_basis: policy.ageBasis ?? 'year_end',
    rules: resolveRules(policy),
  };
}

const lines = [];
lines.push('-- AUTO-GENERATED from packages/core/fixtures/handicap-policy.json — do not edit by hand');
lines.push('-- Regenerate: node scripts/gen-handicap-pgtap.mjs');
lines.push('begin;');
lines.push('create extension if not exists pgtap with schema extensions;');
lines.push(`select plan(${fixture.cases.length + 1});`);
lines.push('');

for (const c of fixture.cases) {
  if (c.special === 'age_basis') {
    const m = memberJson(c.member);
    const basePol = {
      base: 'club_screen',
      combine: 'best_one',
      min_value: 0,
      max_value: 36,
      rounding: 'round',
      rules: [c.rule],
    };
    for (const [basis, expected, label] of [
      ['year_end', c.expect.yearEndFinal, 'year_end'],
      ['event_date', c.expect.eventDateFinal, 'event_date'],
    ]) {
      const p = { ...basePol, age_basis: basis };
      lines.push(`select is(`);
      lines.push(
        `  (public._handicap_compute_pure('${JSON.stringify(p).replace(/'/g, "''")}'::jsonb, '${JSON.stringify(m).replace(/'/g, "''")}'::jsonb, '${fixture.referenceDate}'::timestamptz)->>'final_value')::numeric,`,
      );
      lines.push(`  ${expected}::numeric,`);
      lines.push(`  '${c.id} ${label}'`);
      lines.push(`);`);
      lines.push('');
    }
    continue;
  }
  const p = policyJson(c.policy);
  const m = memberJson(c.member);
  lines.push(`select is(`);
  lines.push(
    `  (public._handicap_compute_pure('${JSON.stringify(p).replace(/'/g, "''")}'::jsonb, '${JSON.stringify(m).replace(/'/g, "''")}'::jsonb, '${fixture.referenceDate}'::timestamptz)->>'final_value')::numeric,`,
  );
  lines.push(`  ${c.expect.finalValue}::numeric,`);
  lines.push(`  '${c.id}'`);
  lines.push(`);`);
  lines.push('');
}

lines.push('');
lines.push("select is(true, true, 'fixture source packages/core/fixtures/handicap-policy.json');");
lines.push('select * from finish();');
lines.push('rollback;');
lines.push('');

// Fix plan: non-special cases + 2 for HP-09 + 1 marker = cases.length - 1 + 2 + 1 = cases.length + 2
const plan = fixture.cases.length + 2;
const out = lines
  .join('\n')
  .replace(/select plan\(\d+\);/, `select plan(${plan});`);

const outPath = path.join(root, 'supabase/tests/0052_handicap_policy_vectors.test.sql');
fs.writeFileSync(outPath, out);
console.log('wrote', outPath, 'plan', plan);
