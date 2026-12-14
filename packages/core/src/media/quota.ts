/**
 * 미디어 용량·플랜 한도 (FR-G11·G13·G14·G17, 03 §4.3, 08 TC-CORE-Q).
 * 순수 함수 — Edge `media-upload-*` 와 같은 규칙을 공유한다.
 */

export const GiB = 1024 ** 3;
export const MiB = 1024 ** 2;

/** 80·95·100% 알림 임계 (FR-G13). last_alert_pct 중복 방지. */
export const QUOTA_ALERT_THRESHOLDS = [80, 95, 100] as const;
export type QuotaAlertPct = (typeof QUOTA_ALERT_THRESHOLDS)[number];

/** FR-G17 기본 1인 일일 업로드 한도 (클럽 설정으로 덮어쓸 수 있음) */
export const DEFAULT_DAILY_UPLOAD_BYTES = 1 * GiB;
export const DEFAULT_DAILY_UPLOAD_FILES = 100;

export type PlanKind = 'base' | 'addon';

export type PlanDef = {
  code: string;
  kind: PlanKind;
  quotaBytes: number;
  maxVideoSec: number;
  maxVideoBytes: number;
  originalQuality: boolean;
  priceMinor: number;
  /** 연 결제 가격. 0이면 연 상품 없음 */
  priceAnnualMinor: number;
  currency: string;
  active: boolean;
};

/**
 * T-074 확정 시드 — DB `plans` 와 동일.
 * 클럽 한도 = free 5GB + 활성 용량 팩 합. plus/pro 는 레거시(비활성).
 */
export const DEFAULT_PLANS: readonly PlanDef[] = [
  {
    code: 'free',
    kind: 'base',
    quotaBytes: 5 * GiB,
    maxVideoSec: 60,
    maxVideoBytes: 200 * MiB,
    originalQuality: false,
    priceMinor: 0,
    priceAnnualMinor: 0,
    currency: 'KRW',
    active: true,
  },
  {
    code: 'plus',
    kind: 'base',
    quotaBytes: 50 * GiB,
    maxVideoSec: 180,
    maxVideoBytes: 500 * MiB,
    originalQuality: true,
    priceMinor: 2900,
    priceAnnualMinor: 0,
    currency: 'KRW',
    active: false,
  },
  {
    code: 'pro',
    kind: 'base',
    quotaBytes: 200 * GiB,
    maxVideoSec: 600,
    maxVideoBytes: 1024 * MiB,
    originalQuality: true,
    priceMinor: 7900,
    priceAnnualMinor: 0,
    currency: 'KRW',
    active: false,
  },
  {
    code: 'addon_20g',
    kind: 'addon',
    quotaBytes: 20 * GiB,
    maxVideoSec: 0,
    maxVideoBytes: 0,
    originalQuality: false,
    priceMinor: 1900,
    priceAnnualMinor: 19_000,
    currency: 'KRW',
    active: true,
  },
  {
    code: 'addon_50g',
    kind: 'addon',
    quotaBytes: 50 * GiB,
    maxVideoSec: 0,
    maxVideoBytes: 0,
    originalQuality: false,
    priceMinor: 3900,
    priceAnnualMinor: 39_000,
    currency: 'KRW',
    active: true,
  },
  {
    code: 'addon_100g',
    kind: 'addon',
    quotaBytes: 100 * GiB,
    maxVideoSec: 0,
    maxVideoBytes: 0,
    originalQuality: false,
    priceMinor: 6900,
    priceAnnualMinor: 69_000,
    currency: 'KRW',
    active: true,
  },
] as const;

export type AddonQty = { code: string; qty: number };

/** 활성 플랜만 (시드·UI 목록) */
export function activePlans(plans: readonly PlanDef[] = DEFAULT_PLANS): PlanDef[] {
  return plans.filter((p) => p.active);
}

/** 기본 플랜 + 애드온 합계 한도 (TC-CORE-Q-06). 비활성 팩 코드는 거부. */
export function computeQuotaBytes(
  planCode: string,
  addons: readonly AddonQty[],
  plans: readonly PlanDef[] = DEFAULT_PLANS,
): number {
  const base = plans.find((p) => p.code === planCode && p.kind === 'base');
  if (!base) throw new Error(`unknown base plan: ${planCode}`);
  let total = base.quotaBytes;
  for (const a of addons) {
    if (!Number.isFinite(a.qty) || a.qty <= 0) continue;
    const def = plans.find((p) => p.code === a.code && p.kind === 'addon' && p.active);
    if (!def) throw new Error(`unknown addon: ${a.code}`);
    total += def.quotaBytes * Math.floor(a.qty);
  }
  return total;
}

export function resolveBasePlan(
  planCode: string,
  plans: readonly PlanDef[] = DEFAULT_PLANS,
): PlanDef {
  const base = plans.find((p) => p.code === planCode && p.kind === 'base');
  if (!base) throw new Error(`unknown base plan: ${planCode}`);
  return base;
}

/** used+reserved 기준 사용률(%) — 소수 유지 */
export function usagePercent(usedBytes: number, reservedBytes: number, quotaBytes: number): number {
  const occupied = usedBytes + reservedBytes;
  if (quotaBytes <= 0) return occupied > 0 ? 100 : 0;
  return (occupied / quotaBytes) * 100;
}

/**
 * 다음에 보낼 알림 % (없으면 null).
 * lastAlertPct 미만의 임계만 후보 — 이미 보낸 단계는 건너뛴다 (TC-CORE-Q-02·03).
 */
export function nextAlertPct(
  usedPct: number,
  lastAlertPct: number,
): QuotaAlertPct | null {
  for (const t of QUOTA_ALERT_THRESHOLDS) {
    if (usedPct >= t && lastAlertPct < t) return t;
  }
  return null;
}

/**
 * 현재 사용률이 아직 넘는 최고 임계(없으면 0).
 * 삭제·대사로 사용량이 내려가면 last_alert_pct 를 이 값으로 낮춰
 * 다시 임계를 넘을 때 알림이 나가게 한다 (FR-G13, T-073).
 */
export function effectiveAlertFloor(usedPct: number): QuotaAlertPct | 0 {
  let floor: QuotaAlertPct | 0 = 0;
  for (const t of QUOTA_ALERT_THRESHOLDS) {
    if (usedPct >= t) floor = t;
  }
  return floor;
}

/** R2 저장비 $0.015/GB·월 → 일 원가(USD micros). NFR-11·03 §4.2 */
export function estimateDailyStorageUsdMicros(storageBytes: number): number {
  if (!Number.isFinite(storageBytes) || storageBytes <= 0) return 0;
  const gib = storageBytes / GiB;
  return Math.round((gib * 0.015) / 30 * 1_000_000);
}

export type QuotaCheckOk = { ok: true; remainingBytes: number };
export type QuotaCheckFail = {
  ok: false;
  code: 'QUOTA_EXCEEDED';
  remainingBytes: number;
};
export type QuotaCheckResult = QuotaCheckOk | QuotaCheckFail;

/** 업로드 전 잔여 용량 (TC-CORE-Q-01). remaining = max(0, quota − used − reserved). */
export function checkQuota(input: {
  usedBytes: number;
  reservedBytes: number;
  requestBytes: number;
  quotaBytes: number;
}): QuotaCheckResult {
  const remainingBytes = Math.max(
    0,
    input.quotaBytes - input.usedBytes - input.reservedBytes,
  );
  if (input.requestBytes > remainingBytes) {
    return { ok: false, code: 'QUOTA_EXCEEDED', remainingBytes };
  }
  return { ok: true, remainingBytes: remainingBytes - input.requestBytes };
}

/**
 * 다운그레이드·유예 후 한도 < 사용량이면 업로드만 차단, 열람은 허용 (TC-CORE-Q-04, FR-G16).
 */
export function isUploadBlocked(usedBytes: number, reservedBytes: number, quotaBytes: number): boolean {
  return usedBytes + reservedBytes >= quotaBytes;
}

export type MediaFileKind = 'image' | 'video';

export type FileAgainstPlanInput = {
  kind: MediaFileKind;
  bytes: number;
  /** 영상일 때 길이(ms). 없으면 길이 검사는 생략 */
  durationMs?: number | null;
};

export type FileAgainstPlanFail = {
  ok: false;
  code: 'FILE_TOO_LARGE';
  detail: 'bytes' | 'duration';
};
export type FileAgainstPlanResult = { ok: true } | FileAgainstPlanFail;

/** 플랜별 영상 길이·용량 상한 (TC-CORE-Q-05, FR-G02·G17) */
export function checkFileAgainstPlan(
  file: FileAgainstPlanInput,
  plan: Pick<PlanDef, 'maxVideoSec' | 'maxVideoBytes'>,
): FileAgainstPlanResult {
  if (file.kind !== 'video') return { ok: true };
  if (plan.maxVideoBytes > 0 && file.bytes > plan.maxVideoBytes) {
    return { ok: false, code: 'FILE_TOO_LARGE', detail: 'bytes' };
  }
  if (
    plan.maxVideoSec > 0 &&
    file.durationMs != null &&
    file.durationMs > plan.maxVideoSec * 1000
  ) {
    return { ok: false, code: 'FILE_TOO_LARGE', detail: 'duration' };
  }
  return { ok: true };
}

export type DailyLimitCheckResult =
  | { ok: true }
  | { ok: false; code: 'DAILY_LIMIT_EXCEEDED'; detail: 'bytes' | 'files' };

/** FR-G17 1인 일일 업로드 한도 */
export function checkDailyUploadLimit(input: {
  usedBytesToday: number;
  filesToday: number;
  requestBytes: number;
  requestFiles: number;
  maxBytes?: number;
  maxFiles?: number;
}): DailyLimitCheckResult {
  const maxBytes = input.maxBytes ?? DEFAULT_DAILY_UPLOAD_BYTES;
  const maxFiles = input.maxFiles ?? DEFAULT_DAILY_UPLOAD_FILES;
  if (input.filesToday + input.requestFiles > maxFiles) {
    return { ok: false, code: 'DAILY_LIMIT_EXCEEDED', detail: 'files' };
  }
  if (input.usedBytesToday + input.requestBytes > maxBytes) {
    return { ok: false, code: 'DAILY_LIMIT_EXCEEDED', detail: 'bytes' };
  }
  return { ok: true };
}

/** 객체 키: clubs/{club}/albums/{album}/{media}/{variant}.{ext} (03 §4.4) */
export function mediaObjectKey(input: {
  clubId: string;
  albumId: string;
  mediaId: string;
  variant: 'orig' | 'lg' | 'th';
  ext: string;
}): string {
  const ext = input.ext.replace(/^\./, '').toLowerCase();
  return `clubs/${input.clubId}/albums/${input.albumId}/${input.mediaId}/${input.variant}.${ext}`;
}

/** 키 prefix (variants 공통) */
export function mediaKeyPrefix(clubId: string, albumId: string, mediaId: string): string {
  return `clubs/${clubId}/albums/${albumId}/${mediaId}/`;
}
