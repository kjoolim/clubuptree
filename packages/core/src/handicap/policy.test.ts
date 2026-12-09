import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  computeAge,
  computeMemberHandicap,
  standardTestPolicy,
  type HandicapPolicy,
  type HandicapRule,
} from './policy.js';

type Fixture = {
  referenceDate: string;
  baseHandicap: number;
  stdRules: HandicapRule[];
  cases: Array<{
    id: string;
    title: string;
    special?: string;
    policy?: {
      combine?: HandicapPolicy['combine'];
      rules?: string[];
      extraRules?: HandicapRule[];
      ageBasis?: HandicapPolicy['ageBasis'];
    };
    member?: {
      age?: number;
      gender?: 'male' | 'female' | 'other';
      tags?: string[];
      clubHandicapScreen?: number;
      omitBirth?: boolean;
      birthYear?: number;
      birthMonth?: number;
      birthDay?: number;
    };
    rule?: HandicapRule;
    expect: Record<string, unknown>;
  }>;
};

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/handicap-policy.json');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as Fixture;

const stdById = new Map(fixture.stdRules.map((r) => [r.id, r]));

function resolveRules(policy: NonNullable<Fixture['cases'][0]['policy']>): HandicapRule[] {
  const fromStd = (policy.rules ?? []).map((id) => {
    const r = stdById.get(id);
    if (!r) throw new Error(`unknown std rule ${id}`);
    return r;
  });
  return [...fromStd, ...(policy.extraRules ?? [])];
}

function memberFromCase(m: NonNullable<Fixture['cases'][0]['member']>) {
  if (m.omitBirth) {
    return {
      clubHandicapScreen: m.clubHandicapScreen ?? fixture.baseHandicap,
      gender: m.gender ?? ('male' as const),
      tags: m.tags ?? ([] as string[]),
    };
  }
  if (m.birthYear != null) {
    return {
      clubHandicapScreen: fixture.baseHandicap,
      birthYear: m.birthYear,
      birthMonth: m.birthMonth ?? 6,
      birthDay: m.birthDay ?? 15,
      gender: m.gender ?? ('male' as const),
      tags: m.tags ?? ([] as string[]),
    };
  }
  const age = m.age ?? 55;
  return {
    clubHandicapScreen: m.clubHandicapScreen ?? fixture.baseHandicap,
    birthYear: 2025 - age,
    birthMonth: 6,
    birthDay: 15,
    gender: m.gender ?? ('male' as const),
    tags: m.tags ?? ([] as string[]),
  };
}

describe('TC-CORE-HP 핸디 정책 (08 §3.6-1) — fixtures/handicap-policy.json', () => {
  for (const c of fixture.cases) {
    it(`${c.id}: ${c.title}`, () => {
      if (c.special === 'age_basis') {
        const m = memberFromCase(c.member!);
        const rule = c.rule!;
        const yearEnd = computeMemberHandicap(
          standardTestPolicy({ rules: [rule], ageBasis: 'year_end' }),
          m,
          { referenceDate: fixture.referenceDate },
        );
        const eventDate = computeMemberHandicap(
          standardTestPolicy({ rules: [rule], ageBasis: 'event_date' }),
          m,
          { referenceDate: fixture.referenceDate },
        );
        expect(computeAge(m, 'year_end', { referenceDate: fixture.referenceDate })).toBe(
          c.expect.yearEndAge,
        );
        expect(computeAge(m, 'event_date', { referenceDate: fixture.referenceDate })).toBe(
          c.expect.eventDateAge,
        );
        expect(yearEnd.finalValue).toBe(c.expect.yearEndFinal);
        expect(eventDate.finalValue).toBe(c.expect.eventDateFinal);
        return;
      }

      const rules = resolveRules(c.policy!);
      const policy = standardTestPolicy({
        rules,
        combine: c.policy!.combine ?? 'best_one',
        ageBasis: c.policy!.ageBasis ?? 'year_end',
      });
      const r = computeMemberHandicap(policy, memberFromCase(c.member!), {
        referenceDate: fixture.referenceDate,
      });
      expect(r.finalValue).toBe(c.expect.finalValue);
      if (c.expect.appliedCount != null) {
        expect(r.applied).toHaveLength(c.expect.appliedCount as number);
      }
      if (Array.isArray(c.expect.warnings)) {
        for (const w of c.expect.warnings as string[]) {
          expect(r.warnings).toContain(w);
        }
      }
    });
  }
});
