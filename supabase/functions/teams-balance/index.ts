// T-033 Edge: teams-balance — core balanceTeams 미리보기 (저장 없음)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.1';

import {
  balanceTeams,
  ConstraintConflictError,
  type TeamConstraint,
} from '../_shared/core/teams/balance.ts';

const bodySchema = z.object({
  event_id: z.string().uuid(),
  kind: z.enum(['jokgu_teams', 'golf_groups']).default('jokgu_teams'),
  team_count: z.number().int().min(2).max(8),
  player_ids: z.array(z.string().uuid()).min(2),
  constraints: z
    .array(
      z.object({
        type: z.enum(['same', 'diff']),
        a: z.string().uuid(),
        b: z.string().uuid(),
      }),
    )
    .optional()
    .default([]),
  seed: z.number().int().optional(),
  recent_window: z.number().int().min(0).max(50).optional().default(10),
});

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

  const metric = body.kind === 'golf_groups' ? 'handicap_field' : 'elo';
  const { data: ratings } = await admin
    .from('player_ratings')
    .select('user_id, value, games, provisional')
    .eq('club_id', eventRow.club_id)
    .eq('metric', metric)
    .in('user_id', body.player_ids);

  const ratingMap = new Map(
    (ratings ?? []).map((r) => [r.user_id as string, r as { value: number; games: number; provisional: boolean }]),
  );
  const clubAvg =
    (ratings ?? []).length > 0
      ? (ratings ?? []).reduce((s, r) => s + Number(r.value), 0) / (ratings ?? []).length
      : 1500;

  const players = body.player_ids.map((id) => {
    const r = ratingMap.get(id);
    return {
      id,
      rating: r ? Number(r.value) : clubAvg,
      provisional: r ? Boolean(r.provisional) : true,
    };
  });

  const constraints: TeamConstraint[] = body.constraints.map((c) =>
    c.type === 'same'
      ? { type: 'same', players: [c.a, c.b] }
      : { type: 'diff', players: [c.a, c.b] },
  );

  const seed = body.seed ?? Math.floor(Math.random() * 1_000_000);

  try {
    const result = balanceTeams({
      players,
      teamCount: body.team_count,
      seed,
      constraints,
      clubAverage: clubAvg,
      maxTeamSize: body.kind === 'golf_groups' ? 4 : undefined,
    });
    return new Response(
      JSON.stringify({
        seed,
        teams: result.teams.map((t) => ({
          team_no: t.index + 1,
          player_ids: t.playerIds,
          avg_rating: Math.round(t.average * 10) / 10,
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
