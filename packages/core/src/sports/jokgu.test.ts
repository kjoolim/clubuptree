import { describe, expect, it } from 'vitest';

import {
  isCompleteSet,
  jokguSetWinner,
  matchWinnerSide,
  summarizeJokguSets,
  validateJokguMatch,
} from './jokgu.js';

const rules15 = { pointsPerSet: 15, setsToWin: 2, deuceCap: 17 };
const rulesNoCap = { pointsPerSet: 15, setsToWin: 2, deuceCap: null };

describe('TC-CORE-JK 족구 세트 규칙', () => {
  it('빈 세트 → SET_INCOMPLETE', () => {
    expect(validateJokguMatch([], rules15)).toEqual({ ok: false, reason: 'SET_INCOMPLETE' });
  });

  it('15:13 · 15:10 → 유효 · side1 승', () => {
    const sets = [
      { setNo: 1, side1: 15, side2: 13 },
      { setNo: 2, side1: 15, side2: 10 },
    ];
    expect(validateJokguMatch(sets, rules15)).toEqual({ ok: true });
    expect(matchWinnerSide(sets, rules15)).toBe(1);
    expect(isCompleteSet(sets[0]!, rules15)).toBe(true);
  });

  it('side2 승', () => {
    const sets = [
      { setNo: 1, side1: 10, side2: 15 },
      { setNo: 2, side1: 12, side2: 15 },
    ];
    expect(matchWinnerSide(sets, rules15)).toBe(2);
  });

  it('15:14 미완 (2점차 필요)', () => {
    expect(
      validateJokguMatch([{ setNo: 1, side1: 15, side2: 14 }], rules15),
    ).toEqual({ ok: false, reason: 'SET_INCOMPLETE' });
    expect(isCompleteSet({ setNo: 1, side1: 15, side2: 14 }, rules15)).toBe(false);
    expect(matchWinnerSide([{ setNo: 1, side1: 15, side2: 14 }], rules15)).toBeNull();
  });

  it('음수 점수 INVALID_SCORE', () => {
    expect(
      validateJokguMatch([{ setNo: 1, side1: -1, side2: 15 }], rules15),
    ).toEqual({ ok: false, reason: 'INVALID_SCORE' });
  });

  it('듀스 17 상한 초과 거부', () => {
    expect(
      validateJokguMatch(
        [
          { setNo: 1, side1: 18, side2: 16 },
          { setNo: 2, side1: 15, side2: 10 },
        ],
        rules15,
      ),
    ).toEqual({ ok: false, reason: 'DEUCE_CAP' });
  });

  it('17:16 상한에서 1점차 종료 허용', () => {
    const sets = [
      { setNo: 1, side1: 17, side2: 16 },
      { setNo: 2, side1: 15, side2: 8 },
    ];
    expect(validateJokguMatch(sets, rules15)).toEqual({ ok: true });
  });

  it('상한 없이 16:14 듀스 종료', () => {
    expect(isCompleteSet({ setNo: 1, side1: 16, side2: 14 }, rulesNoCap)).toBe(true);
  });

  it('이미 시리즈 끝난 뒤 추가 세트 거부', () => {
    expect(
      validateJokguMatch(
        [
          { setNo: 1, side1: 15, side2: 10 },
          { setNo: 2, side1: 15, side2: 11 },
          { setNo: 3, side1: 15, side2: 9 },
        ],
        rules15,
      ),
    ).toEqual({ ok: false, reason: 'SERIES_OVER' });
  });
});

describe('족구 세트 승자·진행 요약 (T-034a)', () => {
  it('끝난 세트는 승리 쪽, 진행 중·음수는 null', () => {
    expect(jokguSetWinner({ setNo: 1, side1: 15, side2: 12 }, rules15)).toBe(1);
    expect(jokguSetWinner({ setNo: 1, side1: 16, side2: 17 }, rules15)).toBe(2);
    expect(jokguSetWinner({ setNo: 1, side1: 14, side2: 15 }, rules15)).toBeNull();
    expect(jokguSetWinner({ setNo: 1, side1: -1, side2: 15 }, rules15)).toBeNull();
  });

  it('세트 점수 규칙을 바꾸면 같은 점수의 판정이 바뀐다', () => {
    const rules21 = { pointsPerSet: 21, setsToWin: 2, deuceCap: null };
    expect(jokguSetWinner({ setNo: 1, side1: 15, side2: 10 }, rules15)).toBe(1);
    expect(jokguSetWinner({ setNo: 1, side1: 15, side2: 10 }, rules21)).toBeNull();
  });

  it('끝난 세트까지 승수를 세고 선승하면 decidedBy', () => {
    expect(
      summarizeJokguSets(
        [
          { setNo: 1, side1: 15, side2: 12 },
          { setNo: 2, side1: 13, side2: 15 },
          { setNo: 3, side1: 9, side2: 15 },
        ],
        rules15,
      ),
    ).toEqual({ wins1: 1, wins2: 2, decidedBy: 2 });
  });

  it('진행 중 세트에서 멈추고, 선승 뒤 세트는 세지 않는다', () => {
    expect(
      summarizeJokguSets(
        [
          { setNo: 1, side1: 15, side2: 12 },
          { setNo: 2, side1: 3, side2: 4 },
        ],
        rules15,
      ),
    ).toEqual({ wins1: 1, wins2: 0, decidedBy: null });
    expect(
      summarizeJokguSets(
        [
          { setNo: 1, side1: 15, side2: 1 },
          { setNo: 2, side1: 15, side2: 2 },
          { setNo: 3, side1: 0, side2: 15 },
        ],
        rules15,
      ),
    ).toEqual({ wins1: 2, wins2: 0, decidedBy: 1 });
  });
});
