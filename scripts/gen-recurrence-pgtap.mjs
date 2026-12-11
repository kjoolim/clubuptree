/**
 * Emit pgTAP assertions from packages/core/src/events/recurrence.vectors.json
 * so Vitest (core) and SQL (_series_occurrences) share one source of truth (08_TEST_PLAN 3.9).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = 'packages/core/src/events/recurrence.vectors.json';
const { cases } = JSON.parse(fs.readFileSync(path.join(root, src), 'utf8'));

const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

const lines = [];
lines.push(`-- AUTO-GENERATED from ${src} — do not edit by hand`);
lines.push('-- Regenerate: node scripts/gen-recurrence-pgtap.mjs');
lines.push('begin;');
lines.push('create extension if not exists pgtap with schema extensions;');
lines.push(`select plan(${cases.length});`);
lines.push('');

for (const c of cases) {
  const call =
    `public._series_occurrences(${lit(c.rrule)}, ${lit(c.dtstart)}::timestamp, ` +
    `${lit(c.untilDate)}::date, ${c.maxCount ?? 'null'}, ${lit(c.horizonDate)}::date, ${c.limit})`;
  const label = `${c.id} ${c.name}`.replace(/'/g, "''");
  if (c.error) {
    lines.push(`select throws_ok($$select ${call}$$, 'P0001', 'VALIDATION_FAILED', '${label}');`);
  } else {
    const expected = c.expect.map((s) => `'${s}'`).join(', ');
    lines.push(`select is(${call}, array[${expected}]::timestamp[], '${label}');`);
  }
}

lines.push('');
lines.push('select * from finish();');
lines.push('rollback;');
lines.push('');

const outPath = path.join(root, 'supabase/tests/0062_recurrence_vectors.test.sql');
fs.writeFileSync(outPath, lines.join('\n'));
console.log('wrote', outPath, 'plan', cases.length);
