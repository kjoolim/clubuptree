import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PLANS,
  GiB,
  MiB,
  activePlans,
  checkDailyUploadLimit,
  checkFileAgainstPlan,
  checkQuota,
  computeQuotaBytes,
  effectiveAlertFloor,
  estimateDailyStorageUsdMicros,
  isUploadBlocked,
  mediaKeyPrefix,
  mediaObjectKey,
  nextAlertPct,
  resolveBasePlan,
  usagePercent,
} from './quota.js';

const free = resolveBasePlan('free');

describe('TC-CORE-Q 용량·플랜 (08 §3.5)', () => {
  it('TC-CORE-Q-01: used 4GB + reserved 0.5GB + 요청 0.6GB → QUOTA_EXCEEDED, remaining 0.5GB', () => {
    const result = checkQuota({
      usedBytes: 4 * GiB,
      reservedBytes: 0.5 * GiB,
      requestBytes: 0.6 * GiB,
      quotaBytes: 5 * GiB,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('QUOTA_EXCEEDED');
      expect(result.remainingBytes).toBe(0.5 * GiB);
    }
  });

  it('잔여가 충분하면 ok와 차감 후 remaining', () => {
    const result = checkQuota({
      usedBytes: 1 * GiB,
      reservedBytes: 0,
      requestBytes: 0.5 * GiB,
      quotaBytes: 5 * GiB,
    });
    expect(result).toEqual({ ok: true, remainingBytes: 3.5 * GiB });
  });

  it('TC-CORE-Q-02: 79.9% → 80.1% 이면 80% 알림 1회', () => {
    expect(nextAlertPct(79.9, 0)).toBeNull();
    expect(nextAlertPct(80.1, 0)).toBe(80);
  });

  it('TC-CORE-Q-03: 이미 80% 알림 후 85%는 없음, 95%에서 1회', () => {
    expect(nextAlertPct(85, 80)).toBeNull();
    expect(nextAlertPct(95, 80)).toBe(95);
    expect(nextAlertPct(100, 95)).toBe(100);
    expect(nextAlertPct(100, 100)).toBeNull();
  });

  it('T-073: 사용량 하락 시 effectiveAlertFloor로 last_alert 재설정', () => {
    expect(effectiveAlertFloor(79)).toBe(0);
    expect(effectiveAlertFloor(80)).toBe(80);
    expect(effectiveAlertFloor(94.9)).toBe(80);
    expect(effectiveAlertFloor(95)).toBe(95);
    expect(effectiveAlertFloor(100)).toBe(100);
    // 100 → 70 으로 내려가면 다시 80% 알림 가능
    expect(nextAlertPct(80, effectiveAlertFloor(70))).toBe(80);
  });

  it('T-073: 일 원가 USD micros (R2 $0.015/GB·월)', () => {
    expect(estimateDailyStorageUsdMicros(0)).toBe(0);
    // 30 GiB → 30 * 0.015 / 30 = $0.015 → 15000 micros
    expect(estimateDailyStorageUsdMicros(30 * GiB)).toBe(15_000);
  });

  it('TC-CORE-Q-04: 다운그레이드로 한도 < 사용량 → 업로드 차단·열람 허용 상태', () => {
    const used = 10 * GiB;
    const quota = 5 * GiB;
    expect(isUploadBlocked(used, 0, quota)).toBe(true);
    const blocked = checkQuota({
      usedBytes: used,
      reservedBytes: 0,
      requestBytes: 1,
      quotaBytes: quota,
    });
    expect(blocked.ok).toBe(false);
    // 열람 허용은 앱/API 정책 — 용량 모듈은 업로드만 거부
    expect(usagePercent(used, 0, quota)).toBeGreaterThan(100);
  });

  it('TC-CORE-Q-05: Free 플랜 영상 61초 / 201MB → FILE_TOO_LARGE', () => {
    const byDuration = checkFileAgainstPlan(
      { kind: 'video', bytes: 100 * MiB, durationMs: 61_000 },
      free,
    );
    expect(byDuration).toEqual({ ok: false, code: 'FILE_TOO_LARGE', detail: 'duration' });

    const byBytes = checkFileAgainstPlan(
      { kind: 'video', bytes: 201 * MiB, durationMs: 30_000 },
      free,
    );
    expect(byBytes).toEqual({ ok: false, code: 'FILE_TOO_LARGE', detail: 'bytes' });

    const ok = checkFileAgainstPlan(
      { kind: 'video', bytes: 200 * MiB, durationMs: 60_000 },
      free,
    );
    expect(ok).toEqual({ ok: true });

    expect(checkFileAgainstPlan({ kind: 'image', bytes: 5 * MiB }, free)).toEqual({
      ok: true,
    });
  });

  it('TC-CORE-Q-06: 플랜 + 애드온 2개 → 한도 = 기본 + 50GB×2', () => {
    expect(computeQuotaBytes('free', [{ code: 'addon_50g', qty: 2 }])).toBe(
      5 * GiB + 50 * GiB * 2,
    );
    expect(computeQuotaBytes('free', [{ code: 'addon_20g', qty: 1 }])).toBe(25 * GiB);
    expect(computeQuotaBytes('free', [{ code: 'addon_100g', qty: 1 }])).toBe(105 * GiB);
    expect(() => computeQuotaBytes('free', [{ code: 'plus', qty: 1 }])).toThrow(/unknown addon/);
  });

  it('시드 플랜이 T-074 확정값과 같다', () => {
    const byCode = new Map(DEFAULT_PLANS.map((p) => [p.code, p]));
    expect(byCode.get('free')?.quotaBytes).toBe(5 * GiB);
    expect(byCode.get('free')?.maxVideoSec).toBe(60);
    expect(byCode.get('free')?.maxVideoBytes).toBe(200 * MiB);
    expect(byCode.get('free')?.originalQuality).toBe(false);
    expect(byCode.get('plus')?.active).toBe(false);
    expect(byCode.get('pro')?.active).toBe(false);
    expect(byCode.get('addon_20g')?.priceMinor).toBe(1900);
    expect(byCode.get('addon_20g')?.priceAnnualMinor).toBe(19_000);
    expect(byCode.get('addon_50g')?.kind).toBe('addon');
    expect(byCode.get('addon_50g')?.quotaBytes).toBe(50 * GiB);
    expect(byCode.get('addon_50g')?.priceMinor).toBe(3900);
    expect(byCode.get('addon_100g')?.priceMinor).toBe(6900);
    expect(byCode.get('addon_100g')?.priceAnnualMinor).toBe(69_000);
    expect(activePlans().map((p) => p.code).sort()).toEqual([
      'addon_100g',
      'addon_20g',
      'addon_50g',
      'free',
    ]);
  });

  it('1인 일일 업로드 한도 (FR-G17)', () => {
    expect(
      checkDailyUploadLimit({
        usedBytesToday: GiB - 1,
        filesToday: 99,
        requestBytes: 2,
        requestFiles: 1,
      }).ok,
    ).toBe(false);
    expect(
      checkDailyUploadLimit({
        usedBytesToday: 0,
        filesToday: 100,
        requestBytes: 1,
        requestFiles: 1,
      }),
    ).toEqual({ ok: false, code: 'DAILY_LIMIT_EXCEEDED', detail: 'files' });
    expect(
      checkDailyUploadLimit({
        usedBytesToday: 0,
        filesToday: 0,
        requestBytes: MiB,
        requestFiles: 1,
      }),
    ).toEqual({ ok: true });
  });

  it('객체 키·prefix (03 §4.4)', () => {
    expect(
      mediaObjectKey({
        clubId: 'c1',
        albumId: 'a1',
        mediaId: 'm1',
        variant: 'th',
        ext: '.webp',
      }),
    ).toBe('clubs/c1/albums/a1/m1/th.webp');
    expect(mediaKeyPrefix('c1', 'a1', 'm1')).toBe('clubs/c1/albums/a1/m1/');
  });
});
