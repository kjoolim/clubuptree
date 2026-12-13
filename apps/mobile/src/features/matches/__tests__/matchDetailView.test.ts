import { golfRoundTitle, golfScoreLines, vsParLabel } from '../matchDetailView';

const t = (key: string, opts?: Record<string, unknown>) => {
  if (key === 'match.golf.evenPar') return '이븐';
  if (key === 'match.golf.vsPar') return `${opts?.sign ?? ''}${opts?.n}`;
  if (key === 'record.golfTitle')
    return `${opts?.course} · ${opts?.holes}홀 · 파 ${opts?.par}`;
  if (key === 'record.me') return '나';
  if (key === 'record.unknownMember') return '알 수 없는 회원';
  return key;
};

describe('SCR-204 골프 경기 상세 표시', () => {
  it('파 대비 +/−·이븐', () => {
    expect(vsParLabel(88, 72, t)).toBe('+16');
    expect(vsParLabel(69, 72, t)).toBe('-3');
    expect(vsParLabel(72, 72, t)).toBe('이븐');
  });

  it('코스·홀·파 제목과 타수 낮은 순 줄', () => {
    expect(
      golfRoundTitle(
        { round_kind: 'screen', course_name: '골프존 식사점', holes: 18, par: 72 },
        t,
      ),
    ).toBe('골프존 식사점 · 18홀 · 파 72');
    const lines = golfScoreLines(
      [
        { user_id: 'me', gross: 90 },
        { user_id: 'a', gross: 82 },
      ],
      { me: 'me', names: { a: '박정훈' }, par: 72, t },
    );
    expect(lines.map((l) => [l.name, l.gross, l.vsPar])).toEqual([
      ['박정훈', 82, '+10'],
      ['나', 90, '+18'],
    ]);
  });
});
