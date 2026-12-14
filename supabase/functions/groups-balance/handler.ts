// T-043 Edge: groups-balance — 골프 조편성 미리보기 (핸디 기준, 저장 없음)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.1';

import { gateBrowserPost, jsonResponse } from '../_shared/cors.ts';
import {
  balanceTeams,
  ConstraintConflictError,
  type TeamConstraintInput,
} from '../_shared/core/teams/balance.ts';
import {
  defaultGroupCount,
  groupsFit,
  MAX_GROUPS,
  resolveGroupHandicaps,
} from '../_shared/core/teams/groupHandicaps.ts';

const constraintSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('same'), a: z.string().uuid(), b: z.string().uuid() }),
  z.object({ type: z.literal('diff'), a: z.string().uuid(), b: z.string().uuid() }),
  z.object({ type: z.literal('together'), members: z.array(z.string().uuid()).min(2) }),
  z.object({
    type: z.literal('fix_team'),
    player_id: z.string().uuid(),
    team_index: z.number().int().min(0).max(MAX_GROUPS - 1),
  }),
  z.object({ type: z.literal('captain'), player_id: z.string().uuid() }),
  z.object({ type: z.literal('gender_mix'), mode: z.enum(['same', 'mixed']) }),
]);

const bodySchema = z.object({
  event_id: z.string().uuid(),
  player_ids: z.array(z.string().uuid()).min(2),
  group_count: z.number().int().min(1).max(MAX_GROUPS).optional(),
  group_size: z.number().int().min(2).max(4).optional().default(4),
  constraints: z.array(constraintSchema).optional().default([]),
  seed: z.number().int().optional(),
  recent_window: z.number().int().min(0).max(50).optional().default(10),
});

function mapConstraints(raw: z.infer<typeof constraintSchema>[]): TeamConstraintInput[] {
  return raw.map((c) => {
    if (c.type === 'same') return { type: 'same', players: [c.a, c.b] };
    if (c.type === 'diff') return { type: 'diff', players: [c.a, c.b] };
    if (c.type === 'together') return { type: 'together', members: c.members };
    if (c.type === 'fix_team') {
      return { type: 'fix_team', playerId: c.player_id, teamIndex: c.team_index };
    }
    if (c.type === 'gender_mix') return { type: 'gender_mix', mode: c.mode };
    return { type: 'captain', playerId: c.player_id };
  });
}

export async function handler(req: Request): Promise<Response> {
  const gated = gateBrowserPost(req);
  if (gated) return gated;

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse(401, { error: 'NOT_AUTHENTICATED' });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return jsonResponse(400, { error: 'VALIDATION_FAILED' });
  }

  const { data: canUser, error: canUserErr } = await userClient.rpc('can_make_teams', {
    p_event: body.event_id,
  });
  if (canUserErr || !canUser) {
    return jsonResponse(403, { error: 'FORBIDDEN' });
  }

  // 대회 스냅샷 > 수동(fixed) > 스크린/필드 클럽 핸디캡 (0055·0099·0104 list_group_handicaps)
  const { data: handicapRows, error: handicapErr } = await userClient.rpc('list_group_handicaps', {
    p_event: body.event_id,
  });
  if (handicapErr) {
    const code = String(handicapErr.message ?? '');
    if (code.includes('NOT_FOUND')) {
      return jsonResponse(404, { error: 'NOT_FOUND' });
    }
    return jsonResponse(403, { error: 'FORBIDDEN' });
  }
  const byUser = new Map(
    ((handicapRows ?? []) as {
      user_id: string;
      handicap: number | null;
      provisional: boolean;
      gender?: string | null;
    }[]).map((r) => [r.user_id, r]),
  );
  const resolved = resolveGroupHandicaps(
    body.player_ids.map((id) => {
      const r = byUser.get(id);
      return {
        id,
        value: r?.handicap == null ? null : Number(r.handicap),
        provisional: r ? Boolean(r.provisional) : true,
      };
    }),
  );
  const players = resolved.players.map((p) => {
    const g = byUser.get(p.id)?.gender;
    const gender = g === 'male' || g === 'female' || g === 'other' ? g : null;
    return { ...p, gender };
  });
  const clubAverage = resolved.clubAverage;
  const groupCount = body.group_count ?? defaultGroupCount(players.length, body.group_size);
  if (!groupsFit(players.length, groupCount, body.group_size)) {
    return jsonResponse(400, { error: 'VALIDATION_FAILED' });
  }

  const seed = body.seed ?? Math.floor(Math.random() * 1_000_000);

  try {
    const result = balanceTeams({
      players,
      teamCount: groupCount,
      seed,
      constraints: mapConstraints(body.constraints),
      clubAverage: clubAverage ?? undefined,
      maxTeamSize: body.group_size,
    });
    return jsonResponse(200, {
      seed,
      groups: result.teams.map((t) => ({
        group_no: t.index + 1,
        player_ids: t.playerIds,
        avg_handicap: Math.round(t.average * 10) / 10,
        captain_id: result.captainsByTeam[t.index] ?? null,
        gender: t.gender ?? null,
      })),
      spread: Math.round(result.spread * 10) / 10,
      repeat_pairs: result.recentPairHits,
      constraint_violations: result.constraintViolations,
      unknown_gender_count: result.unknownGenderCount,
      gender_mix_mode: result.genderMixMode,
    });
  } catch (e) {
    if (e instanceof ConstraintConflictError) {
      return jsonResponse(409, { error: 'CONSTRAINT_CONFLICT', conflicts: e.conflicts });
    }
    return jsonResponse(500, { error: 'INTERNAL' });
  }
}
