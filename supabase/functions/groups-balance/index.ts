// T-043 Edge: groups-balance — 골프 조편성 미리보기 (핸디 기준, 저장 없음)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.1';

import {
  balanceTeams,
  ConstraintConflictError,
  type TeamConstraintInput,
} from '../_shared/core/teams/balance.ts';

const constraintSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('same'), a: z.string().uuid(), b: z.string().uuid() }),
  z.object({ type: z.literal('diff'), a: z.string().uuid(), b: z.string().uuid() }),
  z.object({ type: z.literal('together'), members: z.array(z.string().uuid()).min(2) }),
  z.object({
    type: z.literal('fix_team'),
    player_id: z.string().uuid(),
    team_index: z.number().int().min(0).max(7),
  }),
  z.object({ type: z.literal('captain'), player_id: z.string().uuid() }),
]);

const bodySchema = z.object({
  event_id: z.string().uuid(),
  player_ids: z.array(z.string().uuid()).min(2),
  group_count: z.number().int().min(2).max(8),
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
    return { type: 'captain', playerId: c.player_id };
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: 'NOT_AUTHENTICATED' }), { status: 401 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return new Response(JSON.stringify({ error: 'VALIDATION_FAILED' }), { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: canUser, error: canUserErr } = await userClient.rpc('can_make_teams', {
    p_event: body.event_id,
  });
  if (canUserErr || !canUser) {
    return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
  }

  const { data: eventRow } = await admin
    .from('events')
    .select('club_id')
    .eq('id', body.event_id)
    .maybeSingle();
  if (!eventRow) {
    return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
  }

  const { data: ratings } = await admin
    .from('player_ratings')
    .select('user_id, value, games, provisional')
    .eq('club_id', eventRow.club_id)
    .eq('metric', 'handicap_field')
    .in('user_id', body.player_ids);

  const ratingMap = new Map(
    (ratings ?? []).map((r) => [
      r.user_id as string,
      r as { value: number; games: number; provisional: boolean },
    ]),
  );
  const clubAvg =
    (ratings ?? []).length > 0
      ? (ratings ?? []).reduce((s, r) => s + Number(r.value), 0) / (ratings ?? []).length
      : 24;

  const players = body.player_ids.map((id) => {
    const r = ratingMap.get(id);
    return {
      id,
      rating: r ? Number(r.value) : clubAvg,
      provisional: r ? Boolean(r.provisional) : true,
    };
  });

  const seed = body.seed ?? Math.floor(Math.random() * 1_000_000);

  try {
    const result = balanceTeams({
      players,
      teamCount: body.group_count,
      seed,
      constraints: mapConstraints(body.constraints),
      clubAverage: clubAvg,
      maxTeamSize: body.group_size,
    });
    return new Response(
      JSON.stringify({
        seed,
        groups: result.teams.map((t) => ({
          group_no: t.index + 1,
          player_ids: t.playerIds,
          avg_handicap: Math.round(t.average * 10) / 10,
          captain_id: result.captainsByTeam[t.index] ?? null,
        })),
        spread: Math.round(result.spread * 10) / 10,
        repeat_pairs: result.recentPairHits,
        constraint_violations: result.constraintViolations,
      }),
      { headers: { 'Content-Type': 'application/json' } },
    );
  } catch (e) {
    if (e instanceof ConstraintConflictError) {
      return new Response(
        JSON.stringify({ error: 'CONSTRAINT_CONFLICT', conflicts: e.conflicts }),
        { status: 409 },
      );
    }
    return new Response(JSON.stringify({ error: 'INTERNAL' }), { status: 500 });
  }
});