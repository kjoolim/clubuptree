import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const courtSchema = z.object({
  no: z.number().int(),
  label: z.string(),
  blocked: z.boolean().optional().default(false),
});

const formatSchema = z.object({
  id: z.string(),
  label: z.string(),
  points: z.number().int(),
  games_to_win: z.number().int(),
  deuce_cap: z.number().int().nullable().optional(),
});

const rulesSchema = z.object({
  queue_modes: z.array(z.enum(['solo', 'pair', 'four'])),
  max_grade_gap: z.number().int(),
  max_consecutive: z.number().int(),
  call_timeout_min: z.number().int(),
  game_overtime_min: z.number().int(),
  auto_close_hours: z.number().int(),
  require_score: z.boolean(),
});

const sessionSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  event_id: z.string().uuid().nullable(),
  status: z.enum(['open', 'closed']),
  courts: z.array(courtSchema),
  default_format: formatSchema,
  rules: rulesSchema,
  display_token: z.string().nullable(),
  kiosk_enabled: z.boolean(),
  state_version: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  opened_at: z.string(),
  closed_at: z.string().nullable(),
  locked_at: z.string().nullable(),
});

const playerSchema = z.object({
  session_id: z.string().uuid(),
  user_id: z.string().uuid(),
  state: z.enum(['in', 'resting', 'out']),
  games_played: z.number().int(),
  consecutive_games: z.number().int(),
  checked_in_at: z.string(),
});

const queueSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string().uuid(),
  mode: z.enum(['solo', 'pair', 'four']),
  user_ids: z.array(z.string().uuid()),
  game_type: z.enum(['any', 'md', 'wd', 'xd']),
  created_at: z.string(),
  matched_game_id: z.string().uuid().nullable(),
});

const scoreSchema = z.object({
  t1: z.number().int(),
  t2: z.number().int(),
});

const gameSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string().uuid(),
  seq: z.number().int(),
  status: z.enum(['queued', 'called', 'playing', 'finished', 'void']),
  court_no: z.number().int().nullable(),
  team1: z.array(z.string().uuid()),
  team2: z.array(z.string().uuid()),
  format: formatSchema,
  scores: z.array(scoreSchema).default([]),
  winner: z.union([z.literal(1), z.literal(2)]).nullable().optional(),
  source: z.enum(['auto', 'pair', 'four', 'manual']),
  called_at: z.string().nullable(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  pending_format: formatSchema.nullish(),
  pending_format_by: z.string().uuid().nullish(),
  updated_by: z.string().uuid().nullish(),
  updated_at: z.string().nullish(),
});

const gameEditSchema = z.object({
  id: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  game_id: z.string().uuid(),
  edited_by: z.string().uuid(),
  before: z.record(z.string(), z.unknown()),
  after: z.record(z.string(), z.unknown()),
  reason: z.string().nullable(),
  created_at: z.string(),
});

export type PlaySession = z.infer<typeof sessionSchema>;
export type SessionPlayer = z.infer<typeof playerSchema>;
export type SessionQueueEntry = z.infer<typeof queueSchema>;
export type SessionGame = z.infer<typeof gameSchema>;
export type SessionCourt = z.infer<typeof courtSchema>;
export type SessionGameEdit = z.infer<typeof gameEditSchema>;
export type SessionFormat = z.infer<typeof formatSchema>;
export type QueueMode = SessionQueueEntry['mode'];
export type ScorePair = z.infer<typeof scoreSchema>;

export type GameSnapshot = {
  session: PlaySession;
  game: SessionGame;
  edits: SessionGameEdit[];
  grades: Record<string, string>;
  names: Record<string, string>;
  formats: SessionFormat[];
  /** 현재 사용자 session_players.state (없으면 absent) — FR-I09 수정 권한 */
  myPlayerState: 'in' | 'resting' | 'out' | 'absent';
};

const GAME_COLS =
  'id,session_id,seq,status,court_no,team1,team2,format,scores,winner,source,called_at,started_at,finished_at,pending_format,pending_format_by,updated_by,updated_at';

export type BoardSnapshot = {
  session: PlaySession;
  players: SessionPlayer[];
  queue: SessionQueueEntry[];
  /** 코트·대기용 진행 중 게임 */
  games: SessionGame[];
  /** 오늘 승패 집계용 종료 게임 (FR-I12) */
  finished: SessionGame[];
  eventTitle: string | null;
  grades: Record<string, string>;
  names: Record<string, string>;
};

function throwRpc(error: { message?: string }) {
  const msg = error.message ?? '';
  for (const code of [
    'FORBIDDEN',
    'VALIDATION_FAILED',
    'NOT_FOUND',
    'CONFLICT',
    'INVALID_STATE',
    'UNAUTHORIZED',
  ] as const) {
    if (msg.includes(code)) {
      const e = new Error(code);
      e.name = code;
      throw e;
    }
  }
  throw error;
}

/** Edge session-dispatch — 실패해도 호출측 쓰기 흐름을 막지 않는다 (04 §6-3) */
export async function invokeSessionDispatch(sessionId: string): Promise<void> {
  try {
    const { error } = await getSupabase().functions.invoke('session-dispatch', {
      body: { session_id: sessionId },
    });
    // invoke가 throw 없이 error만 돌려도 무시 (enqueue 등 RPC 성공 유지)
    void error;
  } catch {
    // 네트워크·5xx 등 — 비차단
  }
}

export async function getOpenSessionForEvent(eventId: string): Promise<PlaySession | null> {
  const { data, error } = await getSupabase()
    .from('play_sessions')
    .select(
      'id,club_id,event_id,status,courts,default_format,rules,display_token,kiosk_enabled,state_version,opened_at,closed_at,locked_at',
    )
    .eq('event_id', eventId)
    .eq('status', 'open')
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return sessionSchema.parse(data);
}

export async function loadBoard(sessionId: string): Promise<BoardSnapshot> {
  const sb = getSupabase();
  const { data: sess, error: sessErr } = await sb
    .from('play_sessions')
    .select(
      'id,club_id,event_id,status,courts,default_format,rules,display_token,kiosk_enabled,state_version,opened_at,closed_at,locked_at',
    )
    .eq('id', sessionId)
    .single();
  if (sessErr) throw sessErr;
  const session = sessionSchema.parse(sess);

  const [{ data: players }, { data: queue }, { data: games }, { data: finished }] = await Promise.all([
    sb
      .from('session_players')
      .select('session_id,user_id,state,games_played,consecutive_games,checked_in_at')
      .eq('session_id', sessionId),
    sb
      .from('session_queue')
      .select('id,session_id,mode,user_ids,game_type,created_at,matched_game_id')
      .eq('session_id', sessionId)
      .is('matched_game_id', null)
      .order('created_at', { ascending: true }),
    sb
      .from('session_games')
      .select(GAME_COLS)
      .eq('session_id', sessionId)
      .in('status', ['queued', 'called', 'playing'])
      .order('seq', { ascending: true }),
    sb
      .from('session_games')
      .select(GAME_COLS)
      .eq('session_id', sessionId)
      .eq('status', 'finished')
      .order('seq', { ascending: true }),
  ]);

  const playerRows = z.array(playerSchema).parse(players ?? []);
  const queueRows = z.array(queueSchema).parse(queue ?? []);
  const gameRows = z.array(gameSchema).parse(games ?? []);
  const finishedRows = z.array(gameSchema).parse(finished ?? []);

  let eventTitle: string | null = null;
  if (session.event_id) {
    const { data: ev } = await sb.from('events').select('title').eq('id', session.event_id).maybeSingle();
    eventTitle = (ev?.title as string | undefined) ?? null;
  }

  const { data: gradeRows } = await sb
    .from('member_grades')
    .select('user_id,grade')
    .eq('club_id', session.club_id);
  const grades: Record<string, string> = {};
  for (const g of gradeRows ?? []) {
    grades[g.user_id as string] = g.grade as string;
  }

  const { data: memberRows } = await sb.rpc('list_club_members', { p_club_id: session.club_id });
  const names: Record<string, string> = {};
  for (const m of memberRows ?? []) {
    const row = m as { user_id: string; name?: string };
    names[row.user_id] = (row.name ?? '').trim() || row.user_id.slice(0, 4);
  }

  return {
    session,
    players: playerRows,
    queue: queueRows,
    games: gameRows,
    finished: finishedRows,
    eventTitle,
    grades,
    names,
  };
}

export async function openSession(payload: {
  event_id: string;
  courts: { no: number; label: string; blocked?: boolean }[];
  default_format?: Record<string, unknown>;
  rules?: Record<string, unknown>;
  kiosk_enabled?: boolean;
}): Promise<string> {
  const { data, error } = await getSupabase().rpc('open_session', { p_payload: payload });
  if (error) throwRpc(error);
  return z.string().uuid().parse(data);
}

export async function closeSession(sessionId: string): Promise<void> {
  const { error } = await getSupabase().rpc('close_session', { p_session_id: sessionId });
  if (error) throwRpc(error);
}

const sessionRecapSchema = z.object({
  session_id: z.string().uuid(),
  club_id: z.string().uuid(),
  status: z.string(),
  players: z.array(
    z.object({
      user_id: z.string().uuid(),
      name: z.string(),
      grade: z.string().nullable().optional(),
      games: z.number().int(),
      wins: z.number().int(),
      rating: z.union([z.number(), z.string(), z.null()]).transform((v) => (v == null ? null : Number(v))),
      delta: z.union([z.number(), z.string()]).transform((v) => Number(v)),
    }),
  ),
  frequent_pairs: z.array(
    z.object({
      a_id: z.string().uuid(),
      a_name: z.string(),
      b_id: z.string().uuid(),
      b_name: z.string(),
      games: z.number().int(),
      wins: z.number().int(),
    }),
  ),
});

export type SessionRecap = z.infer<typeof sessionRecapSchema>;

/** FR-I12 오늘 기록·자주 함께한 짝 */
export async function getSessionRecap(sessionId: string): Promise<SessionRecap> {
  const { data, error } = await getSupabase().rpc('get_session_recap', {
    p_session_id: sessionId,
  });
  if (error) throwRpc(error);
  return sessionRecapSchema.parse(data);
}

const bmGradeRowSchema = z.object({
  rank: z.number().nullable(),
  user_id: z.string().uuid(),
  name: z.string(),
  grade: z.string().nullable().optional(),
  value: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  games: z.number().int(),
  wins: z.number().int(),
  provisional: z.boolean(),
  delta_30d: z.union([z.number(), z.string()]).transform((v) => Number(v)),
});

export type BmGradeLeaderboardRow = z.infer<typeof bmGradeRowSchema>;

/** FR-I12 급수별 랭킹 */
export async function getBmGradeLeaderboard(
  clubId: string,
  opts?: { grade?: string | null; limit?: number; offset?: number },
): Promise<BmGradeLeaderboardRow[]> {
  const { data, error } = await getSupabase().rpc('get_bm_grade_leaderboard', {
    p_club_id: clubId,
    p_grade: opts?.grade ?? null,
    p_limit: opts?.limit ?? 50,
    p_offset: opts?.offset ?? 0,
  });
  if (error) throwRpc(error);
  return z.array(bmGradeRowSchema).parse(data ?? []);
}

export async function checkIn(sessionId: string, userId?: string): Promise<void> {
  const { error } = await getSupabase().rpc('check_in', {
    p_session_id: sessionId,
    p_user_id: userId ?? null,
  });
  if (error) throwRpc(error);
}

export async function checkOut(sessionId: string, userId?: string): Promise<void> {
  const { error } = await getSupabase().rpc('check_out', {
    p_session_id: sessionId,
    p_user_id: userId ?? null,
  });
  if (error) throwRpc(error);
  void invokeSessionDispatch(sessionId);
}

export async function setResting(sessionId: string, resting: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_resting', {
    p_session_id: sessionId,
    p_resting: resting,
  });
  if (error) throwRpc(error);
}

export async function enqueue(input: {
  sessionId: string;
  mode: QueueMode;
  userIds: string[];
  gameType?: 'any' | 'md' | 'wd' | 'xd';
}): Promise<string> {
  const { data, error } = await getSupabase().rpc('enqueue', {
    p_session_id: input.sessionId,
    p_mode: input.mode,
    p_user_ids: input.userIds,
    p_game_type: input.gameType ?? 'any',
  });
  if (error) throwRpc(error);
  void invokeSessionDispatch(input.sessionId);
  return z.string().uuid().parse(data);
}

export async function leaveQueue(queueId: string): Promise<void> {
  const { error } = await getSupabase().rpc('leave_queue', { p_queue_id: queueId });
  if (error) throwRpc(error);
}

export async function clearCourt(gameId: string, sessionId: string): Promise<void> {
  const { error } = await getSupabase().rpc('clear_court', { p_game_id: gameId });
  if (error) throwRpc(error);
  void invokeSessionDispatch(sessionId);
}

/** SCR-611 코트 게임 스냅샷 — 브로드캐스트 payload 쓰지 않고 테이블 조회 (FR-I08·I09) */
export async function loadGame(gameId: string): Promise<GameSnapshot> {
  const sb = getSupabase();
  const { data: gameRow, error: gameErr } = await sb
    .from('session_games')
    .select(GAME_COLS)
    .eq('id', gameId)
    .single();
  if (gameErr) throw gameErr;
  const game = gameSchema.parse(gameRow);

  const { data: sess, error: sessErr } = await sb
    .from('play_sessions')
    .select(
      'id,club_id,event_id,status,courts,default_format,rules,display_token,kiosk_enabled,state_version,opened_at,closed_at,locked_at',
    )
    .eq('id', game.session_id)
    .single();
  if (sessErr) throw sessErr;
  const session = sessionSchema.parse(sess);

  const {
    data: { user },
  } = await sb.auth.getUser();
  const meId = user?.id;

  const [{ data: edits }, { data: gradeRows }, { data: memberRows }, { data: settings }, playerRes] =
    await Promise.all([
      sb
        .from('session_game_edits')
        .select('id,game_id,edited_by,before,after,reason,created_at')
        .eq('game_id', gameId)
        .order('created_at', { ascending: false })
        .limit(20),
      sb.from('member_grades').select('user_id,grade').eq('club_id', session.club_id),
      sb.rpc('list_club_members', { p_club_id: session.club_id }),
      sb.from('club_settings').select('bm_formats').eq('club_id', session.club_id).maybeSingle(),
      meId
        ? sb
            .from('session_players')
            .select('state')
            .eq('session_id', game.session_id)
            .eq('user_id', meId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const grades: Record<string, string> = {};
  for (const g of gradeRows ?? []) {
    grades[g.user_id as string] = g.grade as string;
  }
  const names: Record<string, string> = {};
  for (const m of memberRows ?? []) {
    const row = m as { user_id: string; name?: string };
    names[row.user_id] = (row.name ?? '').trim() || row.user_id.slice(0, 4);
  }

  const formatsRaw = (settings?.bm_formats as unknown) ?? [session.default_format];
  const formats = z.array(formatSchema).parse(formatsRaw);
  const rawState = (playerRes.data as { state?: string } | null)?.state;
  const myPlayerState =
    rawState === 'in' || rawState === 'resting' || rawState === 'out' ? rawState : 'absent';

  return {
    session,
    game,
    edits: z.array(gameEditSchema).parse(edits ?? []),
    grades,
    names,
    formats,
    myPlayerState,
  };
}

export async function courtStart(gameId: string, format?: SessionFormat | null): Promise<void> {
  const { error } = await getSupabase().rpc('court_start', {
    p_game_id: gameId,
    p_format: format ?? null,
  });
  if (error) throwRpc(error);
}

export async function updateScore(
  gameId: string,
  scores: ScorePair[],
  format?: SessionFormat | null,
): Promise<void> {
  const { error } = await getSupabase().rpc('update_score', {
    p_game_id: gameId,
    p_scores: scores,
    p_format: format ?? null,
  });
  if (error) throwRpc(error);
}

export async function confirmFormatChange(gameId: string): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_format_change', { p_game_id: gameId });
  if (error) throwRpc(error);
}

/** 성공 후 session-dispatch (실패 비차단) — SCR-611 코트 아웃 */
export async function courtFinish(
  gameId: string,
  sessionId: string,
  scores: ScorePair[],
): Promise<void> {
  const { error } = await getSupabase().rpc('court_finish', {
    p_game_id: gameId,
    p_scores: scores,
  });
  if (error) throwRpc(error);
  void invokeSessionDispatch(sessionId);
}

export async function editLockedGame(
  gameId: string,
  scores: ScorePair[],
  reason: string,
): Promise<void> {
  const { error } = await getSupabase().rpc('edit_locked_game', {
    p_game_id: gameId,
    p_scores: scores,
    p_reason: reason,
  });
  if (error) throwRpc(error);
}

export async function adminBlockCourt(
  sessionId: string,
  courtNo: number,
  blocked: boolean,
): Promise<void> {
  const { error } = await getSupabase().rpc('admin_block_court', {
    p_session_id: sessionId,
    p_court_no: courtNo,
    p_blocked: blocked,
  });
  if (error) throwRpc(error);
}

export async function adminReorder(sessionId: string, gameIds: string[]): Promise<void> {
  const { error } = await getSupabase().rpc('admin_reorder', {
    p_session_id: sessionId,
    p_game_ids: gameIds,
  });
  if (error) throwRpc(error);
}

/**
 * broadcast payload는 회원이 위조할 수 있다(05_API §4).
 * 화면 상태로 쓰지 않고 항상 null — 구독측은 onChange로 테이블을 다시 읽는다.
 */
export function boardStateFromBroadcast(_payload: unknown): null {
  return null;
}

/** Realtime: private board — postgres_changes + broadcast `saved`는 재조회 신호만 (SCR-610) */
export function subscribeBoardChannel(
  sessionId: string,
  onChange: () => void,
): { notifyReload: () => void; close: () => void } {
  const supabase = getSupabase();
  const channel = supabase
    .channel(`session:${sessionId}:board`, { config: { private: true } })
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'play_sessions', filter: `id=eq.${sessionId}` },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'session_players', filter: `session_id=eq.${sessionId}` },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'session_queue', filter: `session_id=eq.${sessionId}` },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'session_games', filter: `session_id=eq.${sessionId}` },
      () => onChange(),
    )
    .on('broadcast', { event: 'saved' }, () => {
      // payload는 읽지도 않는다(위조 가능). 재조회 신호만 (05_API §4).
      onChange();
    })
    .subscribe();

  return {
    /** 빈 payload만 보낸다 — 수신측은 상태로 쓰지 않음 */
    notifyReload: () => {
      void channel.send({ type: 'broadcast', event: 'saved', payload: {} });
    },
    close: () => {
      void supabase.removeChannel(channel);
    },
  };
}
