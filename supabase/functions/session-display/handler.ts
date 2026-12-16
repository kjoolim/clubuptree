// T-136: session-display — display_token으로 읽기 전용 스냅샷 (FR-I11, SCR-613)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.1';

import { gateBrowserPost, jsonResponse } from '../_shared/cors.ts';
import { fetchClubDisplayNames, fetchClubDisplayPlaceholders } from './names.ts';

const bodySchema = z.object({
  token: z.string().min(8).max(128),
});

type CourtRow = { no: number; label: string; blocked?: boolean };
type ScorePair = { t1: number; t2: number };

function nameOf(uid: string, names: Map<string, string>): string {
  return names.get(uid) ?? '—';
}

export async function handler(req: Request): Promise<Response> {
  const gated = gateBrowserPost(req);
  if (gated) return gated;

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(500, { error: 'SERVER_MISCONFIGURED' });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return jsonResponse(422, {
      error: { code: 'VALIDATION_FAILED', message_key: 'errors.validation' },
    });
  }

  const admin = createClient(supabaseUrl, serviceKey);

  const { data: session, error: sessErr } = await admin
    .from('play_sessions')
    .select(
      'id, club_id, event_id, status, courts, default_format, rules, display_token, kiosk_enabled, locked_at, closed_at',
    )
    .eq('display_token', body.token)
    .maybeSingle();

  if (sessErr) {
    return jsonResponse(500, { error: 'SERVER_ERROR' });
  }
  if (!session || session.display_token == null || session.status !== 'open') {
    return jsonResponse(410, {
      error: { code: 'GONE', message_key: 'session.display.gone' },
    });
  }

  const clubId = session.club_id as string;
  const sessionId = session.id as string;
  const rules = (session.rules ?? {}) as { game_overtime_min?: number };
  const overtimeMin = typeof rules.game_overtime_min === 'number' ? rules.game_overtime_min : 25;
  const kioskEnabled = Boolean(session.kiosk_enabled);

  let names: Map<string, string>;
  let placeholders = new Set<string>();
  try {
    names = await fetchClubDisplayNames(admin, clubId);
    placeholders = await fetchClubDisplayPlaceholders(admin, clubId);
  } catch {
    return jsonResponse(500, { error: 'SERVER_ERROR' });
  }

  const [
    { data: club },
    { data: event },
    { data: players },
    { data: activeGames },
    { data: queuedGames },
    { data: queue },
  ] = await Promise.all([
    admin.from('clubs').select('name').eq('id', clubId).maybeSingle(),
    session.event_id
      ? admin.from('events').select('title').eq('id', session.event_id).maybeSingle()
      : Promise.resolve({ data: null as { title: string } | null }),
    admin.from('session_players').select('user_id, state').eq('session_id', sessionId),
    admin
      .from('session_games')
      .select('id, status, court_no, team1, team2, scores, called_at, started_at')
      .eq('session_id', sessionId)
      .in('status', ['called', 'playing']),
    admin
      .from('session_games')
      .select('id, seq, team1, team2, source, status')
      .eq('session_id', sessionId)
      .eq('status', 'queued')
      .order('seq', { ascending: true })
      .limit(5),
    admin
      .from('session_queue')
      .select('id, mode, user_ids')
      .eq('session_id', sessionId)
      .is('matched_game_id', null),
  ]);

  const playerState = new Map<string, string>();
  for (const p of players ?? []) {
    playerState.set(p.user_id as string, p.state as string);
  }

  const checkedIn = [...playerState.values()].filter((s) => s === 'in' || s === 'resting').length;
  const resting = [...playerState.values()].filter((s) => s === 'resting').length;

  type ActiveGame = {
    id: string;
    status: string;
    court_no: number | null;
    team1: string[];
    team2: string[];
    scores: ScorePair[] | null;
    called_at: string | null;
    started_at: string | null;
  };

  const gameByCourt = new Map<number, ActiveGame>();
  for (const raw of activeGames ?? []) {
    const g = raw as ActiveGame;
    if (g.court_no != null) gameByCourt.set(g.court_no, g);
  }

  const courts = ((session.courts as CourtRow[]) ?? []).map((c) => {
    const g = gameByCourt.get(c.no);
    if (!g) {
      return {
        no: c.no,
        label: c.label,
        blocked: Boolean(c.blocked),
        game: null,
      };
    }
    const team1 = (g.team1 ?? []).map((id) => nameOf(id, names));
    const team2 = (g.team2 ?? []).map((id) => nameOf(id, names));
    return {
      no: c.no,
      label: c.label,
      blocked: Boolean(c.blocked),
      game: {
        id: g.id,
        status: g.status,
        team1,
        team2,
        team1_ids: g.team1 ?? [],
        team2_ids: g.team2 ?? [],
        scores: g.scores ?? [],
        called_at: g.called_at,
        started_at: g.started_at,
      },
    };
  });

  const next = ((queuedGames as {
    id: string;
    team1: string[];
    team2: string[];
  }[] | null) ?? []).map((g, i) => {
    const t1 = (g.team1 ?? []).map((id) => nameOf(id, names));
    const t2 = (g.team2 ?? []).map((id) => nameOf(id, names));
    return {
      rank: i + 1,
      game_id: g.id,
      label: `${t1.join(' · ')} vs ${t2.join(' · ')}`,
    };
  });

  const soloWaiting = ((queue as { mode: string; user_ids: string[] }[] | null) ?? [])
    .filter((q) => q.mode === 'solo')
    .reduce((n, q) => n + (q.user_ids?.length ?? 0), 0);

  const format = session.default_format as { label?: string } | null;

  // 키오스크: 아직 체크인하지 않은 회원(표시 이름만)
  const checkInList = kioskEnabled
    ? [...names.entries()]
        .filter(([uid]) => {
          const st = playerState.get(uid);
          return st == null || st === 'out' || st === 'absent';
        })
        .map(([user_id, name]) => ({
          user_id,
          name,
          is_placeholder: placeholders.has(user_id),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    : [];

  return jsonResponse(200, {
    session_id: sessionId,
    club_name: (club?.name as string) ?? '',
    event_title: (event?.title as string) ?? '',
    format_label: format?.label ?? '',
    checked_in: checkedIn,
    resting,
    kiosk_enabled: kioskEnabled,
    overtime_min: overtimeMin,
    check_in_path: `/session/${sessionId}`,
    courts,
    next,
    solo_waiting: soloWaiting,
    check_in_list: checkInList,
  });
}
