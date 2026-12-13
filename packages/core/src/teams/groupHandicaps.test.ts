import { describe, expect, it } from 'vitest';

import { balanceTeams } from './balance.js';
import {
  defaultGroupCount,
  groupsFit,
  resolveGroupHandicaps,
  defaultStartMode,
  startSlots,
} from './groupHandicaps.js';

describe('조편성 핸디 (T-043a, FR-B17)', () => {
  it('배치 중·기록 없는 회원은 확정 핸디 평균으로 채우고, 표시는 null', () => {
    const r = resolveGroupHandicaps([
      { id: 'a', value: 8, provisional: false },
      { id: 'b', value: 20, provisional: false },
      { id: 'c', value: 0, provisional: true },
      { id: 'd', value: null, provisional: true },
    ]);
    expect(r.clubAverage).toBe(14);
    expect(r.players).toEqual([
      { id: 'a', rating: 8, provisional: false },
      { id: 'b', rating: 20, provisional: false },
      { id: 'c', rating: 14, provisional: true },
      { id: 'd', rating: 14, provisional: true },
    ]);
    expect(r.shown).toEqual({ a: 8, b: 20, c: null, d: null });
  });

  it('확정 핸디가 하나도 없으면 모두 0으로 본다', () => {
    const r = resolveGroupHandicaps([
      { id: 'a', value: null, provisional: true },
      { id: 'b', value: 0, provisional: true },
    ]);
    expect(r.clubAverage).toBeNull();
    expect(r.players.map((p) => p.rating)).toEqual([0, 0]);
  });

  it('실제 핸디로 짜면 조별 평균 차이가 고정값보다 의미 있게 작다', () => {
    const entries = [8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30].map((v, i) => ({
      id: `p${i}`,
      value: v,
      provisional: false,
    }));
    const { players } = resolveGroupHandicaps(entries);
    const result = balanceTeams({ players, teamCount: 3, seed: 7, maxTeamSize: 4 });
    expect(result.spread).toBeLessThanOrEqual(1);
    const avgs = result.teams.map((t) => t.average);
    expect(Math.min(...avgs)).toBeGreaterThan(17);
  });

  it('40명은 4인 10조로 한 번에 짠다', () => {
    const players = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, rating: 5 + (i % 25) }));
    expect(defaultGroupCount(40, 4)).toBe(10);
    const result = balanceTeams({ players, teamCount: 10, seed: 1, maxTeamSize: 4 });
    expect(result.teams).toHaveLength(10);
    expect(result.teams.every((t) => t.playerIds.length === 4)).toBe(true);
  });

  it('기본 조 수는 ceil(참석/조 인원), 1~12·참석 수 이하', () => {
    expect(defaultGroupCount(1, 4)).toBe(1);
    expect(defaultGroupCount(3, 4)).toBe(1);
    expect(defaultGroupCount(5, 4)).toBe(2);
    expect(defaultGroupCount(13, 4)).toBe(4);
    expect(defaultGroupCount(13, 3)).toBe(5);
    expect(defaultGroupCount(60, 4)).toBe(12);
    expect(defaultGroupCount(9, 9)).toBe(3);
    expect(defaultGroupCount(9, 1)).toBe(5);
    expect(defaultGroupCount(0, 4)).toBe(1);
  });

  it('조 수·인원으로 모두 들어가는지 검사한다', () => {
    expect(groupsFit(1, 1, 4)).toBe(true);
    expect(groupsFit(1, 2, 4)).toBe(false);
    expect(groupsFit(12, 3, 4)).toBe(true);
    expect(groupsFit(13, 3, 4)).toBe(false);
    expect(groupsFit(2, 3, 4)).toBe(false);
    expect(groupsFit(40, 13, 4)).toBe(false);
    expect(groupsFit(10, 2, 5)).toBe(false);
    expect(groupsFit(4, 2, 1)).toBe(false);
  });

  it('한 코스 출발은 모두 OUT, 간격만큼 차례로', () => {
    expect(startSlots(3, 8, 'single')).toEqual([
      { offsetMin: 0, course: 0 },
      { offsetMin: 8, course: 0 },
      { offsetMin: 16, course: 0 },
    ]);
  });

  it('두 코스 출발은 OUT/IN 번갈아, 같은 시간대에 두 조씩', () => {
    expect(startSlots(5, 8, 'double')).toEqual([
      { offsetMin: 0, course: 0 },
      { offsetMin: 0, course: 1 },
      { offsetMin: 8, course: 0 },
      { offsetMin: 8, course: 1 },
      { offsetMin: 16, course: 0 },
    ]);
  });

  it('조 수·간격이 이상하면 빈 목록·0분으로 막는다', () => {
    expect(startSlots(0, 8, 'single')).toEqual([]);
    expect(startSlots(-2, 8, 'double')).toEqual([]);
    expect(startSlots(2, -5, 'single').map((s) => s.offsetMin)).toEqual([0, 0]);
  });

  it('기준 조 수 바로 아래면 한 코스, 정확히·넘으면 두 코스 (FR-B18)', () => {
    expect(defaultStartMode(4, 5)).toBe('single');
    expect(defaultStartMode(5, 5)).toBe('double');
    expect(defaultStartMode(6, 5)).toBe('double');
  });

  it('클럽 기본값(7분, 5조 기준)으로 4조는 7분 간격 전부 OUT', () => {
    const slots = startSlots(4, 7, defaultStartMode(4, 5));
    expect(slots.map((s) => s.offsetMin)).toEqual([0, 7, 14, 21]);
    expect(slots.every((s) => s.course === 0)).toBe(true);
  });

  it('홀수 조(7조) 두 코스: 마지막 조는 OUT 혼자 다음 시각', () => {
    const slots = startSlots(7, 7, defaultStartMode(7, 5));
    expect(slots.map((s) => [s.offsetMin, s.course])).toEqual([
      [0, 0],
      [0, 1],
      [7, 0],
      [7, 1],
      [14, 0],
      [14, 1],
      [21, 0],
    ]);
  });
});
