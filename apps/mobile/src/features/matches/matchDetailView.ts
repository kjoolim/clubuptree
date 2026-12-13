// SCR-204 경기 상세 표시 모델 (족구 세트 / 골프 코스·타수·+/-)

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export type GolfRoundInfo = {
  round_kind: 'screen' | 'field';
  course_name: string;
  holes: number;
  par: number;
};

export type GolfScoreRow = { user_id: string; gross: number };

/** 파 대비 "+16" · "−3" · "이븐" */
export function vsParLabel(gross: number, par: number, t: Translate): string {
  const diff = gross - par;
  if (diff === 0) return t('match.golf.evenPar');
  return t('match.golf.vsPar', { sign: diff > 0 ? '+' : '', n: diff });
}

export function golfRoundTitle(round: GolfRoundInfo, t: Translate): string {
  return t('record.golfTitle', {
    course: round.course_name,
    holes: round.holes,
    par: round.par,
  });
}

export function golfKindLabel(kind: GolfRoundInfo['round_kind'], t: Translate): string {
  return t(`record.roundKind.${kind}`);
}

/** 타수 낮은 순. 내 점수면 "나" */
export function golfScoreLines(
  scores: GolfScoreRow[],
  input: { me: string | undefined; names: Record<string, string>; par: number; t: Translate },
): { userId: string; name: string; gross: number; vsPar: string }[] {
  return [...scores]
    .sort((a, b) => a.gross - b.gross)
    .map((s) => ({
      userId: s.user_id,
      name:
        s.user_id === input.me
          ? input.t('record.me')
          : (input.names[s.user_id] ?? input.t('record.unknownMember')),
      gross: s.gross,
      vsPar: vsParLabel(s.gross, input.par, input.t),
    }));
}
