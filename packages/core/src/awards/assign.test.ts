import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  assignAwards,
  type AwardDedupe,
  type AwardHistoryEntry,
  type AwardTypeInput,
  type ManualAwardPick,
  type StandingLine,
} from './assign.js';

type Fixture = {
  eventDate: string;
  grossStandings: StandingLine[];
  netStandings: StandingLine[];
  stdTypes: AwardTypeInput[];
  cases: Array<{
    id: string;
    title: string;
    dedupe?: Partial<AwardDedupe>;
    typeDedupe?: Record<string, AwardDedupe>;
    history?: AwardHistoryEntry[];
    extraTypes?: AwardTypeInput[];
    manual?: ManualAwardPick[];
    netStandingsSlice?: number;
    expectUsers?: Record<string, string | null>;
    expectDistinctNet?: boolean;
    expectNotUser?: { award: string; user_id: string };
    expectEmpty?: string;
    expectWarning?: string;
    expectSkip?: { award: string; user_id: string; reason: string };
    idempotent?: boolean;
  }>;
};

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/awards-assign.json');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as Fixture;

function buildTypes(c: Fixture['cases'][0]): AwardTypeInput[] {
  const std = fixture.stdTypes.map((t) => {
    const dedupe = c.typeDedupe?.[t.id] ?? { ...(c.dedupe ?? {}) };
    return { ...t, dedupe };
  });
  return [...std, ...(c.extraTypes ?? [])];
}

function runCase(c: Fixture['cases'][0]) {
  return assignAwards({
    event_date: fixture.eventDate,
    award_types: buildTypes(c),
    gross_standings: fixture.grossStandings,
    net_standings:
      c.netStandingsSlice != null
        ? fixture.netStandings.slice(0, c.netStandingsSlice)
        : fixture.netStandings,
    history: c.history ?? [],
    manual: c.manual ?? [],
  });
}

function byId(assignments: ReturnType<typeof assignAwards>['assignments'], id: string) {
  return assignments.find((a) => a.award_type_id === id);
}

describe('TC-CORE-AW 시상 배정 (fixtures/awards-assign.json)', () => {
  for (const c of fixture.cases) {
    it(`${c.id}: ${c.title}`, () => {
      if (c.idempotent) {
        const a = runCase(c);
        const b = runCase(c);
        expect(a).toEqual(b);
        return;
      }

      const { assignments } = runCase(c);

      if (c.expectUsers) {
        for (const [awardId, userId] of Object.entries(c.expectUsers)) {
          expect(byId(assignments, awardId)?.user_id ?? null).toBe(userId);
        }
      }

      if (c.expectDistinctNet) {
        const netUsers = ['net1', 'net2', 'net3'].map((id) => byId(assignments, id)?.user_id);
        expect(new Set(netUsers).size).toBe(3);
      }

      if (c.expectNotUser) {
        expect(byId(assignments, c.expectNotUser.award)?.user_id).not.toBe(c.expectNotUser.user_id);
      }

      if (c.expectEmpty) {
        expect(byId(assignments, c.expectEmpty)?.basis.empty).toBe(true);
      }

      if (c.expectWarning) {
        expect((byId(assignments, c.expectWarning)?.warnings.length ?? 0) > 0).toBe(true);
      }

      if (c.expectSkip) {
        const row = byId(assignments, c.expectSkip.award);
        expect(
          row?.skipped.some(
            (s) => s.user_id === c.expectSkip!.user_id && s.reason === c.expectSkip!.reason,
          ),
        ).toBe(true);
      }
    });
  }
});
