import {
  bumpScore,
  checkTeams,
  confirmTarget,
  normalizeSets,
  removeSet,
  scoreState,
  todayRange,
  toggleSide,
  type SetRow,
} from '../jokguForm';

const rules = { pointsPerSet: 15, setsToWin: 2, deuceCap: 17 };

function press(
  state: { sets: SetRow[]; active: number },
  side: 1 | 2,
  times: number,
  delta: 1 | -1 = 1,
) {
  let next = state;
  for (let i = 0; i < times; i += 1) next = bumpScore(next, side, delta, rules);
  return next;
}

describe('jokguForm (T-034a, SCR-202)', () => {
  it('세트가 끝나면 다음 빈 세트로 넘어가고, 선승하면 더 붙이지 않는다', () => {
    let s = { sets: [{ s1: 0, s2: 0 }], active: 0 };
    s = press(s, 1, 15);
    expect(s.sets).toEqual([
      { s1: 15, s2: 0 },
      { s1: 0, s2: 0 },
    ]);
    expect(s.active).toBe(1);
    s = press(s, 1, 15);
    expect(s.sets).toHaveLength(2);
    expect(s.active).toBe(1);
    expect(scoreState(s.sets, rules)).toMatchObject({ wins1: 2, wins2: 0, winner: 1 });
  });

  it('듀스 상한과 0점 아래로는 움직이지 않는다', () => {
    let s = { sets: [{ s1: 16, s2: 16 }], active: 0 };
    s = press(s, 1, 3);
    expect(s.sets[0]).toEqual({ s1: 17, s2: 16 });
    const zero = press({ sets: [{ s1: 0, s2: 0 }], active: 0 }, 2, 1, -1);
    expect(zero.sets[0]).toEqual({ s1: 0, s2: 0 });
  });

  it('앞 세트를 고쳐 미완료가 되어도 뒤 세트를 지우거나 새로 붙이지 않는다', () => {
    const sets = [
      { s1: 15, s2: 12 },
      { s1: 13, s2: 15 },
      { s1: 9, s2: 15 },
    ];
    const s = bumpScore({ sets, active: 0 }, 1, -1, rules);
    expect(s.sets).toEqual([{ s1: 14, s2: 12 }, sets[1], sets[2]]);
    expect(scoreState(s.sets, rules).validation).toEqual({ ok: false, reason: 'SET_INCOMPLETE' });
  });

  it('선승 뒤 점수가 든 세트는 남겨서 SERIES_OVER로 알리고, 지우면 저장할 수 있다', () => {
    const sets = normalizeSets(
      [
        { s1: 15, s2: 1 },
        { s1: 15, s2: 2 },
        { s1: 3, s2: 0 },
      ],
      rules,
    );
    expect(sets).toHaveLength(3);
    expect(scoreState(sets, rules).validation).toEqual({ ok: false, reason: 'SERIES_OVER' });
    const removed = removeSet({ sets, active: 2 }, 2, rules);
    expect(removed.sets).toHaveLength(2);
    expect(scoreState(removed.sets, rules).winner).toBe(1);
  });

  it('클럽 세트 점수가 21점이면 15:0은 아직 끝나지 않은 세트다', () => {
    const rules21 = { pointsPerSet: 21, setsToWin: 2, deuceCap: null };
    expect(normalizeSets([{ s1: 15, s2: 0 }], rules21)).toHaveLength(1);
    expect(scoreState([{ s1: 15, s2: 0 }], rules21).validation).toEqual({
      ok: false,
      reason: 'SET_INCOMPLETE',
    });
  });

  it('팀 배정은 같은 팀을 다시 누르면 빠지고, 인원 조건을 검사한다', () => {
    let a = toggleSide({}, 'u1', 1);
    expect(checkTeams(a, 4)).toEqual({ ok: false, reason: 'needBoth' });
    a = toggleSide(a, 'u2', 2);
    expect(checkTeams(a, 4)).toEqual({ ok: true });
    expect(toggleSide(a, 'u1', 1)).toEqual({ u2: 2 });
    a = toggleSide(toggleSide(a, 'u3', 2), 'u4', 2);
    expect(checkTeams(a, 2)).toEqual({ ok: false, reason: 'tooMany' });
  });

  it('확인 요청 대상: 운영진은 바로 확정, 내가 뛴 팀의 상대, 둘 다 아니면 양쪽', () => {
    const a = { me: 2 as const, other: 1 as const };
    expect(confirmTarget(a, 'me', true)).toEqual({ kind: 'admin' });
    expect(confirmTarget(a, 'me', false)).toEqual({ kind: 'side', side: 1 });
    expect(confirmTarget(a, 'other', false)).toEqual({ kind: 'side', side: 2 });
    expect(confirmTarget(a, 'nobody', false)).toEqual({ kind: 'both' });
  });

  it('오늘 범위는 사용자 시간대 자정 기준이다', () => {
    expect(todayRange(new Date('2099-12-18T16:30:00Z'), 'Asia/Seoul')).toEqual({
      from: '2099-12-18T15:00:00.000Z',
      to: '2099-12-19T15:00:00.000Z',
    });
  });
});
