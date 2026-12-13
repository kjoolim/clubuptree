import { describe, expect, it } from 'vitest';

import {
  ANALYTICS_EVENT_NAMES,
  KPI_IDS,
  KPI_TARGETS,
  PILOT_LAUNCH_MIN_MET,
  aggregateWeeklyKpis,
  computeAdminSatisfaction,
  computeAdminWeeklyUsage,
  computeConfirmRate,
  computeJoinRate,
  computeRsvpRate,
  computeWauRate,
  isAnalyticsEventName,
  isInWeek,
  rateAsPercent,
  safeRate,
  summarizeEventWeek,
  weekBoundsUtc,
  type AnalyticsEventRow,
} from './kpi.js';

describe('TC-CORE-KPI 파일럿 KPI 집계 (PRD §9, 09_PILOT §1·§8.1·§9)', () => {
  it('KPI 6개 ID·목표가 PRD와 같다', () => {
    expect([...KPI_IDS]).toEqual([
      'join_rate',
      'rsvp_rate',
      'admin_weekly_usage',
      'confirm_rate',
      'wau_rate',
      'admin_satisfaction',
    ]);
    expect(KPI_TARGETS.join_rate).toBe(0.7);
    expect(KPI_TARGETS.rsvp_rate).toBe(0.6);
    expect(KPI_TARGETS.admin_weekly_usage).toBe(1);
    expect(KPI_TARGETS.confirm_rate).toBe(0.8);
    expect(KPI_TARGETS.wau_rate).toBe(0.5);
    expect(KPI_TARGETS.admin_satisfaction).toBe(0.5);
    expect(PILOT_LAUNCH_MIN_MET).toBe(4);
  });

  it('TC-CORE-KPI-01: 가입률 21/30 → 70%, 목표 달성', () => {
    const r = computeJoinRate(21, 30);
    expect(r.value).toBeCloseTo(0.7, 10);
    expect(rateAsPercent(r.value)).toBe(70);
    expect(r.met).toBe(true);
    expect(r.numerator).toBe(21);
    expect(r.denominator).toBe(30);
  });

  it('TC-CORE-KPI-02: 가입률 20/30 → 미달, 단톡 0명이면 측정 불가', () => {
    expect(computeJoinRate(20, 30).met).toBe(false);
    expect(computeJoinRate(5, 0).value).toBeNull();
    expect(computeJoinRate(5, 0).met).toBeNull();
  });

  it('TC-CORE-KPI-03: 응답률 60% 경계·초과·미달', () => {
    expect(computeRsvpRate(6, 10).met).toBe(true);
    expect(computeRsvpRate(5, 10).met).toBe(false);
    expect(computeRsvpRate(7, 10).value).toBeCloseTo(0.7, 10);
  });

  it('TC-CORE-KPI-04: 운영진 주간 사용 — 일정·공지 합 ≥1이면 달성', () => {
    expect(computeAdminWeeklyUsage(0, 0).met).toBe(false);
    expect(computeAdminWeeklyUsage(1, 0)).toMatchObject({
      value: 1,
      met: true,
      eventsCreated: 1,
      noticesCreated: 0,
    });
    expect(computeAdminWeeklyUsage(0, 2).value).toBe(2);
    expect(computeAdminWeeklyUsage(-3, 1.9).eventsCreated).toBe(0);
    expect(computeAdminWeeklyUsage(-3, 1.9).noticesCreated).toBe(1);
  });

  it('TC-CORE-KPI-05: 확정률 80% 경계', () => {
    expect(computeConfirmRate(8, 10).met).toBe(true);
    expect(computeConfirmRate(7, 10).met).toBe(false);
    expect(computeConfirmRate(8, 0).met).toBeNull();
  });

  it('TC-CORE-KPI-06: WAU 50% 경계, 분자가 분모보다 커도 1로 자름', () => {
    expect(computeWauRate(15, 30).met).toBe(true);
    expect(computeWauRate(14, 30).met).toBe(false);
    expect(computeWauRate(40, 30).value).toBe(1);
    expect(computeWauRate(40, 30).numerator).toBe(40);
  });

  it('TC-CORE-KPI-07: 운영진 만족 과반(≥50%)', () => {
    expect(computeAdminSatisfaction(2, 4).met).toBe(true);
    expect(computeAdminSatisfaction(1, 4).met).toBe(false);
    expect(computeAdminSatisfaction(0, 0).met).toBeNull();
  });

  it('TC-CORE-KPI-08: 주간 리포트 — 4개 이상 달성 시 launchReady', () => {
    const week = weekBoundsUtc(Date.UTC(2026, 11, 14)); // 월요일
    const report = aggregateWeeklyKpis({
      weekStartMs: week.startMs,
      activeMembers: 21,
      chatRosterSize: 30,
      rsvpResponded: 18,
      rsvpEligible: 30,
      eventsCreated: 1,
      noticesCreated: 0,
      matchesConfirmed: 8,
      matchesEntered: 10,
      weeklyActiveUsers: 16,
      satisfactionPositive: 3,
      satisfactionTotal: 4,
    });

    expect(report.weekEndMs - report.weekStartMs).toBe(7 * 86_400_000);
    expect(report.metCount).toBe(6);
    expect(report.measurableCount).toBe(6);
    expect(report.launchReady).toBe(true);
    expect(report.metrics.join_rate.met).toBe(true);
    expect(report.metrics.admin_weekly_usage.value).toBe(1);
  });

  it('TC-CORE-KPI-09: 만족도 미실시·미달 조합 — launchReady false, measurable 감소', () => {
    const report = aggregateWeeklyKpis({
      weekStartMs: 0,
      activeMembers: 10,
      chatRosterSize: 30, // 미달
      rsvpResponded: 10,
      rsvpEligible: 20, // 50% 미달
      eventsCreated: 0,
      noticesCreated: 0, // 미달
      matchesConfirmed: 9,
      matchesEntered: 10, // 달성
      weeklyActiveUsers: 20,
      // satisfaction 생략 → 미측정
    });

    expect(report.metrics.admin_satisfaction.met).toBeNull();
    expect(report.metrics.admin_satisfaction.value).toBeNull();
    expect(report.metrics.wau_rate.met).toBe(true);
    expect(report.metrics.confirm_rate.met).toBe(true);
    expect(report.metCount).toBe(2);
    expect(report.measurableCount).toBe(5);
    expect(report.launchReady).toBe(false);
  });

  it('TC-CORE-KPI-10: safeRate·rateAsPercent 경계', () => {
    expect(safeRate(1, 0)).toBeNull();
    expect(safeRate(Number.NaN, 10)).toBeNull();
    expect(safeRate(-2, 10)).toBe(0);
    expect(safeRate(15, 10)).toBe(1);
    expect(rateAsPercent(null)).toBeNull();
    expect(rateAsPercent(Number.NaN)).toBeNull();
    expect(rateAsPercent(0.705)).toBe(71);
    expect(rateAsPercent(1.5)).toBe(100);
    expect(rateAsPercent(-0.2)).toBe(0);
  });

  it('TC-CORE-KPI-11: weekBoundsUtc는 월요일 00:00 UTC 주', () => {
    // 2026-12-14(월) 15:00 UTC → 그 주 월요일 시작
    const mon = weekBoundsUtc(Date.UTC(2026, 11, 14, 15));
    expect(mon.startMs).toBe(Date.UTC(2026, 11, 14));
    expect(mon.endMs).toBe(Date.UTC(2026, 11, 21));

    // 일요일은 직전 월요일에 속함
    const sun = weekBoundsUtc(Date.UTC(2026, 11, 13, 12));
    expect(sun.startMs).toBe(Date.UTC(2026, 11, 7));
    expect(sun.endMs).toBe(Date.UTC(2026, 11, 14));

    expect(weekBoundsUtc(Number.NaN).startMs).toBe(weekBoundsUtc(0).startMs);
    expect(aggregateWeeklyKpis({
      weekStartMs: Number.NaN,
      activeMembers: 0,
      chatRosterSize: 0,
      rsvpResponded: 0,
      rsvpEligible: 0,
      eventsCreated: 0,
      noticesCreated: 0,
      matchesConfirmed: 0,
      matchesEntered: 0,
      weeklyActiveUsers: 0,
      satisfactionTotal: null,
    }).weekStartMs).toBe(0);

    expect(isInWeek(Date.UTC(2026, 11, 14), mon.startMs, mon.endMs)).toBe(true);
    expect(isInWeek(Date.UTC(2026, 11, 21), mon.startMs, mon.endMs)).toBe(false);
    expect(isInWeek(Number.NaN, mon.startMs, mon.endMs)).toBe(false);
  });

  it('TC-CORE-KPI-12: 이벤트 주간 요약·고유 WAU·이름 가드', () => {
    const club = 'club-a';
    const week = weekBoundsUtc(Date.UTC(2026, 11, 16));
    const rows: AnalyticsEventRow[] = [
      {
        name: ANALYTICS_EVENT_NAMES.sessionStart,
        userId: 'u1',
        clubId: club,
        createdAtMs: week.startMs + 1,
      },
      {
        name: ANALYTICS_EVENT_NAMES.eventCreated,
        userId: 'admin',
        clubId: club,
        createdAtMs: week.startMs + 2,
      },
      {
        name: ANALYTICS_EVENT_NAMES.noticeCreated,
        userId: 'admin',
        clubId: club,
        createdAtMs: week.startMs + 3,
      },
      {
        name: ANALYTICS_EVENT_NAMES.rsvpSubmitted,
        userId: 'u2',
        clubId: club,
        createdAtMs: week.startMs + 4,
      },
      {
        name: ANALYTICS_EVENT_NAMES.matchEntered,
        userId: 'u1',
        clubId: club,
        createdAtMs: week.startMs + 5,
      },
      {
        name: ANALYTICS_EVENT_NAMES.matchConfirmed,
        userId: 'u2',
        clubId: club,
        createdAtMs: week.startMs + 6,
      },
      {
        name: ANALYTICS_EVENT_NAMES.memberJoined,
        userId: 'u3',
        clubId: club,
        createdAtMs: week.startMs + 7,
      },
      {
        name: ANALYTICS_EVENT_NAMES.pushOptOut,
        userId: 'u1',
        clubId: club,
        createdAtMs: week.startMs + 8,
      },
      // 다른 클럽·주 밖·알 수 없는 이름
      {
        name: ANALYTICS_EVENT_NAMES.eventCreated,
        userId: 'x',
        clubId: 'other',
        createdAtMs: week.startMs + 1,
      },
      {
        name: ANALYTICS_EVENT_NAMES.sessionStart,
        userId: 'u9',
        clubId: club,
        createdAtMs: week.endMs,
      },
      {
        name: 'unknown_event',
        userId: 'u4',
        clubId: club,
        createdAtMs: week.startMs + 9,
      },
      {
        name: ANALYTICS_EVENT_NAMES.sessionStart,
        userId: null,
        clubId: club,
        createdAtMs: week.startMs + 10,
      },
    ];

    const s = summarizeEventWeek(rows, club, week.startMs, week.endMs);
    expect(s).toEqual({
      eventsCreated: 1,
      noticesCreated: 1,
      matchesEntered: 1,
      matchesConfirmed: 1,
      rsvpSubmitted: 1,
      memberJoined: 1,
      pushOptOut: 1,
      weeklyActiveUsers: 5, // admin, u1, u2, u3, u4 (null·타클럽·주밖 제외)
    });

    expect(isAnalyticsEventName('session_start')).toBe(true);
    expect(isAnalyticsEventName('nope')).toBe(false);

    const usage = computeAdminWeeklyUsage(s.eventsCreated, s.noticesCreated);
    expect(usage.met).toBe(true);
  });
});
