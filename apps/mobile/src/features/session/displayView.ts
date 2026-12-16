import type { DisplaySnapshot } from './displayApi';

export type DisplayCourtCard = {
  no: number;
  label: string;
  blocked: boolean;
  kind: 'empty' | 'called' | 'playing' | 'overtime';
  gameId: string | null;
  namesLine1: string;
  namesLine2: string;
  scoreT1: number | null;
  scoreT2: number | null;
  elapsedMin: number | null;
};

export type DisplayViewModel = {
  title: string;
  meta: { checkedIn: number; formatLabel: string };
  courts: DisplayCourtCard[];
  nextLines: { rank: number; label: string }[];
  soloWaiting: number;
  checkInPath: string;
  kioskEnabled: boolean;
  checkInList: { user_id: string; name: string; is_placeholder?: boolean }[];
  sessionId: string;
};

function joinNames(names: string[]): string {
  return names.filter(Boolean).join(' · ') || '—';
}

function elapsedMinutes(iso: string | null, nowMs: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((nowMs - t) / 60_000));
}

/** SCR-613 큰 화면 뷰모델 — 호출 중·초과 판정 (FR-I11) */
export function buildDisplayView(
  snap: DisplaySnapshot,
  nowMs: number = Date.now(),
): DisplayViewModel {
  const titleParts = [snap.club_name, snap.event_title].filter((s) => s.trim().length > 0);
  const courts: DisplayCourtCard[] = snap.courts.map((c) => {
    if (!c.game) {
      return {
        no: c.no,
        label: c.label,
        blocked: Boolean(c.blocked),
        kind: 'empty',
        gameId: null,
        namesLine1: '',
        namesLine2: '',
        scoreT1: null,
        scoreT2: null,
        elapsedMin: null,
      };
    }
    const g = c.game;
    const t1 = g.team1;
    const t2 = g.team2;
    const last = g.scores[g.scores.length - 1];
    const startedMin = elapsedMinutes(g.started_at, nowMs);
    const calledMin = elapsedMinutes(g.called_at, nowMs);
    let kind: DisplayCourtCard['kind'] = g.status === 'called' ? 'called' : 'playing';
    if (g.status === 'playing' && startedMin != null && startedMin >= snap.overtime_min) {
      kind = 'overtime';
    }
    return {
      no: c.no,
      label: c.label,
      blocked: Boolean(c.blocked),
      kind,
      gameId: g.id,
      namesLine1: joinNames(t1),
      namesLine2: joinNames(t2),
      scoreT1: last?.t1 ?? (g.status === 'playing' ? 0 : null),
      scoreT2: last?.t2 ?? (g.status === 'playing' ? 0 : null),
      elapsedMin: g.status === 'called' ? calledMin : startedMin,
    };
  });

  return {
    title: titleParts.join(' · ') || snap.session_id,
    meta: { checkedIn: snap.checked_in, formatLabel: snap.format_label },
    courts,
    nextLines: snap.next.map((n) => ({ rank: n.rank, label: n.label })),
    soloWaiting: snap.solo_waiting,
    checkInPath: snap.check_in_path,
    kioskEnabled: snap.kiosk_enabled,
    checkInList: snap.check_in_list,
    sessionId: snap.session_id,
  };
}

export function formatClock(nowMs: number, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(new Date(nowMs));
  } catch {
    const d = new Date(nowMs);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}
