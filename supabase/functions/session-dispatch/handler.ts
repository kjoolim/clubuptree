// T-132: session-dispatch — core matchBadmintonGames → apply_session_dispatch
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.1';

import { gateBrowserPost, jsonResponse } from '../_shared/cors.ts';
import {
  gradeIndexOf,
  matchBadmintonGames,
  type BmConstraint,
  type BmGameType,
  type BmGender,
  type BmHistory,
  type BmMatchedGame,
  type BmPlayer,
  type BmQueueEntry,
} from '../_shared/core/badminton/matchmaking.ts';
import { timingSafeEqualUtf8 } from '../push-dispatch/auth.ts';

const bodySchema = z.object({
  session_id: z.string().uuid(),
  seed: z.number().int().optional(),
});

function mapGender(raw: string | null | undefined): BmGender {
  if (raw === 'male' || raw === 'female') return raw;
  return 'unknown';
}

function gamesToRpcPayload(games: BmMatchedGame[]) {
  return games.map((g) => ({
    team1: g.team1,
    team2: g.team2,
    source: g.source,
    queue_entry_ids: g.queueEntryIds,
  }));
}

export async function handler(req: Request): Promise<Response> {
  const gated = gateBrowserPost(req);
  if (gated) return gated;

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const cronSecret = Deno.env.get('SESSION_DISPATCH_SECRET');

  const authHeader = req.headers.get('Authorization') ?? '';
  const isCron =
    cronSecret != null &&
    cronSecret.length > 0 &&
    timingSafeEqualUtf8(authHeader, `Bearer ${cronSecret}`);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return jsonResponse(400, { error: 'VALIDATION_FAILED' });
  }

  const admin = createClient(supabaseUrl, serviceKey);

  if (!isCron) {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return jsonResponse(401, { error: 'NOT_AUTHENTICATED' });
    }
    const { data: sessRow } = await admin
      .from('play_sessions')
      .select('club_id')
      .eq('id', body.session_id)
      .maybeSingle();
    if (!sessRow) {
      return jsonResponse(404, { error: 'NOT_FOUND' });
    }
    const { data: isMember, error: memErr } = await userClient.rpc('is_club_member', {
      p_club: sessRow.club_id,
    });
    if (memErr || !isMember) {
      return jsonResponse(403, { error: 'FORBIDDEN' });
    }
  }

  const { data: session, error: sessErr } = await admin
    .from('play_sessions')
    .select('id, club_id, status, rules, default_format, state_version')
    .eq('id', body.session_id)
    .maybeSingle();
  if (sessErr || !session) {
    return jsonResponse(404, { error: 'NOT_FOUND' });
  }
  if (session.status !== 'open') {
    return jsonResponse(200, { discarded: true, reason: 'closed', created: 0, assigned: 0 });
  }

  const stateVersion = Number(session.state_version ?? 0);
  const clubId = session.club_id as string;

  const [{ data: settings }, { data: playersRows }, { data: queueRows }, { data: gameRows }] =
    await Promise.all([
      admin.from('club_settings').select('bm_grades, bm_rules').eq('club_id', clubId).maybeSingle(),
      admin
        .from('session_players')
        .select('user_id, state, games_played, consecutive_games, checked_in_at')
        .eq('session_id', body.session_id),
      admin
        .from('session_queue')
        .select('id, mode, user_ids, game_type, created_at, matched_game_id')
        .eq('session_id', body.session_id)
        .is('matched_game_id', null),
      admin
        .from('session_games')
        .select('team1, team2, status, finished_at')
        .eq('session_id', body.session_id)
        .eq('status', 'finished'),
    ]);

  const grades = (settings?.bm_grades as string[] | null) ?? [];
  const rulesJson = (session.rules as Record<string, unknown>) ?? {};
  const maxGradeGap = Number(rulesJson.max_grade_gap ?? 1);
  const maxConsecutive = Number(rulesJson.max_consecutive ?? 2);

  const userIds = (playersRows ?? [])
    .filter((p) => p.state === 'in')
    .map((p) => p.user_id as string);

  const [{ data: gradeRows }, { data: privateRows }, { data: ratingRows }, { data: constraintRows }] =
    await Promise.all([
      admin.from('member_grades').select('user_id, grade').eq('club_id', clubId).in('user_id', userIds),
      admin
        .from('member_private')
        .select('user_id, gender')
        .eq('club_id', clubId)
        .in('user_id', userIds),
      admin
        .from('player_ratings')
        .select('user_id, value')
        .eq('club_id', clubId)
        .eq('metric', 'elo')
        .in('user_id', userIds),
      admin
        .from('saved_group_constraints')
        .select('constraint_def, active')
        .eq('club_id', clubId)
        .eq('active', true)
        .limit(200),
    ]);

  const gradeMap = new Map((gradeRows ?? []).map((g) => [g.user_id as string, g.grade as string]));
  const genderMap = new Map(
    (privateRows ?? []).map((g) => [g.user_id as string, mapGender(g.gender as string | null)]),
  );
  const ratingMap = new Map(
    (ratingRows ?? []).map((r) => [r.user_id as string, Number(r.value)]),
  );

  const queueByUser = new Map<string, number>();
  for (const q of queueRows ?? []) {
    const created = Date.parse(q.created_at as string);
    for (const uid of (q.user_ids as string[]) ?? []) {
      const prev = queueByUser.get(uid);
      if (prev == null || created < prev) queueByUser.set(uid, created);
    }
  }

  const players: BmPlayer[] = (playersRows ?? [])
    .filter((p) => p.state === 'in')
    .map((p) => {
      const id = p.user_id as string;
      const grade = gradeMap.get(id) ?? '';
      return {
        id,
        gradeIndex: gradeIndexOf(grades, grade),
        rating: ratingMap.get(id) ?? 1500,
        gender: genderMap.get(id) ?? 'unknown',
        gamesPlayed: Number(p.games_played ?? 0),
        consecutiveGames: Number(p.consecutive_games ?? 0),
        queuedAtMs: queueByUser.get(id) ?? Date.parse(p.checked_in_at as string),
      };
    });

  const queue: BmQueueEntry[] = (queueRows ?? []).map((q) => ({
    id: q.id as string,
    mode: q.mode as BmQueueEntry['mode'],
    userIds: q.user_ids as string[],
    gameType: (q.game_type as BmGameType) ?? 'any',
    createdAtMs: Date.parse(q.created_at as string),
  }));

  const partnerCounts: NonNullable<BmHistory['partnerCounts']> = [];
  const opponentCounts: NonNullable<BmHistory['opponentCounts']> = [];
  for (const g of gameRows ?? []) {
    const t1 = g.team1 as string[];
    const t2 = g.team2 as string[];
    if (t1?.length === 2) partnerCounts.push({ a: t1[0]!, b: t1[1]!, count: 1 });
    if (t2?.length === 2) partnerCounts.push({ a: t2[0]!, b: t2[1]!, count: 1 });
    for (const a of t1 ?? []) {
      for (const b of t2 ?? []) {
        opponentCounts.push({ a, b, count: 1 });
      }
    }
  }

  const constraints: BmConstraint[] = [];
  for (const c of constraintRows ?? []) {
    const def = c.constraint_def as { type?: string; players?: string[]; a?: string; b?: string } | null;
    if (!def) continue;
    const type = def.type;
    const pair =
      Array.isArray(def.players) && def.players.length >= 2
        ? ([def.players[0]!, def.players[1]!] as [string, string])
        : def.a && def.b
          ? ([def.a, def.b] as [string, string])
          : null;
    if (!pair) continue;
    if (type === 'same') constraints.push({ type: 'same', players: pair });
    else if (type === 'diff') constraints.push({ type: 'diff', players: pair });
  }

  const seed =
    body.seed ??
    Math.abs(
      [...body.session_id].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, stateVersion),
    );

  const matched = matchBadmintonGames({
    players,
    queue,
    rules: { maxGradeGap, maxConsecutive },
    seed,
    constraints,
    history: { partnerCounts, opponentCounts },
  });

  const { data: applied, error: applyErr } = await admin.rpc('apply_session_dispatch', {
    p_session_id: body.session_id,
    p_games: gamesToRpcPayload(matched.games),
    p_state_version: stateVersion,
  });

  if (applyErr) {
    // 앱 흐름 비차단: 호출측은 이미 enqueue 등을 성공한 뒤임
    return jsonResponse(500, { error: 'APPLY_FAILED', details: applyErr.message });
  }

  const result = (applied ?? {}) as Record<string, unknown>;
  if (result.discarded === true) {
    return jsonResponse(200, {
      discarded: true,
      reason: result.reason ?? 'version',
      created: 0,
      assigned: 0,
      deferred: matched.deferred,
    });
  }

  return jsonResponse(200, {
    discarded: false,
    created: result.created ?? 0,
    assigned: result.assigned ?? 0,
    discarded_count: result.discarded_count ?? 0,
    remaining_queue: matched.remainingQueueIds.length,
    deferred: matched.deferred,
    seed,
  });
}
