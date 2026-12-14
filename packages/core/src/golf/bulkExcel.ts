/**
 * 운영진 엑셀 일괄 등록 파서·양식 행 (CLU-181 / FR-B13 확장).
 * SheetJS 등 파일 I/O는 앱 레이어. 여기는 2차원 행만 다룬다.
 */

import { isValidHoleStroke } from './scorecard.js';

export type BulkExcelRosterMember = {
  userId: string;
  name: string;
};

export type BulkExcelMeta = {
  holes: 9 | 18;
  /** 길이=holes. null은 파 미상 */
  holePars: readonly (number | null)[];
  frontCourseName?: string;
  backCourseName?: string;
};

export type BulkExcelRowStatus = 'ok' | 'name_confirm' | 'sum_mismatch' | 'range_error';

export type BulkExcelPreviewRow = {
  rowIndex: number;
  name: string;
  userId: string | null;
  gross: number | null;
  /** null = 홀 칸 전부 비어 합계만 */
  holeScores: number[] | null;
  outSum: number | null;
  inSum: number | null;
  status: BulkExcelRowStatus;
};

export type BulkExcelParseResult =
  | { ok: true; rows: BulkExcelPreviewRow[]; holePars: (number | null)[] }
  | { ok: false; reason: 'empty' | 'header' | 'holes' };

export const BULK_EXCEL_HEADERS = {
  name: '이름',
  memberId: '_member_id',
  front: '전반',
  back: '후반',
  total: '합계',
  parLabel: '파',
} as const;

const HEADER_COLS = 5; // 이름~합계

function cellStr(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return String(v).trim();
}

function cellNum(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = cellStr(v);
  if (!s.length) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalizeName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

/** 양식용 2차원 행 (헤더 + 파 행 + 참석자). */
export function buildBulkExcelSheetRows(
  roster: readonly BulkExcelRosterMember[],
  meta: BulkExcelMeta,
): string[][] {
  const holes = meta.holes;
  const holeHeaders = Array.from({ length: holes }, (_, i) => String(i + 1));
  const header = [
    BULK_EXCEL_HEADERS.name,
    BULK_EXCEL_HEADERS.memberId,
    BULK_EXCEL_HEADERS.front,
    BULK_EXCEL_HEADERS.back,
    BULK_EXCEL_HEADERS.total,
    ...holeHeaders,
  ];
  const pars = meta.holePars.slice(0, holes);
  while (pars.length < holes) pars.push(null);
  const parRow = [
    BULK_EXCEL_HEADERS.parLabel,
    '',
    meta.frontCourseName ?? '',
    meta.backCourseName ?? '',
    '',
    ...pars.map((p) => (p == null ? '' : String(p))),
  ];
  const data = roster.map((m) => [
    m.name,
    m.userId,
    meta.frontCourseName ?? '',
    meta.backCourseName ?? '',
    '',
    ...Array.from({ length: holes }, () => ''),
  ]);
  return [header, parRow, ...data];
}

function findHeaderRow(rows: unknown[][]): number {
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const r = rows[i] ?? [];
    if (cellStr(r[0]) === BULK_EXCEL_HEADERS.name) return i;
  }
  return -1;
}

function resolveMember(
  memberIdRaw: string,
  name: string,
  roster: readonly BulkExcelRosterMember[],
): string | null {
  if (memberIdRaw.length > 0) {
    const byId = roster.find((m) => m.userId === memberIdRaw);
    if (byId) return byId.userId;
  }
  const key = normalizeName(name);
  if (!key.length) return null;
  const matches = roster.filter((m) => normalizeName(m.name) === key);
  if (matches.length === 1) return matches[0]!.userId;
  return null;
}

function classifyRow(input: {
  userId: string | null;
  gross: number | null;
  holeScores: (number | null)[];
  holes: 9 | 18;
}): { status: BulkExcelRowStatus; holeScores: number[] | null; gross: number | null } {
  const { userId, holes } = input;
  let { gross } = input;
  const cells = input.holeScores.slice(0, holes);
  while (cells.length < holes) cells.push(null);

  const filled = cells.filter((x): x is number => x != null);
  const emptyCount = cells.filter((x) => x == null).length;
  const allEmpty = emptyCount === holes;
  const allFilled = emptyCount === 0;

  if (!allEmpty && !allFilled) {
    return { status: 'range_error', holeScores: null, gross };
  }

  if (!allEmpty) {
    if (!cells.every((x) => x != null && isValidHoleStroke(x))) {
      return { status: 'range_error', holeScores: null, gross };
    }
    const scores = cells as number[];
    const sum = scores.reduce((a, b) => a + b, 0);
    if (gross == null) gross = sum;
    if (gross !== sum) {
      return { status: 'sum_mismatch', holeScores: scores, gross };
    }
    if (userId == null) {
      return { status: 'name_confirm', holeScores: scores, gross };
    }
    return { status: 'ok', holeScores: scores, gross };
  }

  // 합계만
  if (gross == null || !Number.isInteger(gross) || gross < 18 || gross > 200) {
    return { status: 'range_error', holeScores: null, gross };
  }
  if (userId == null) {
    return { status: 'name_confirm', holeScores: null, gross };
  }
  return { status: 'ok', holeScores: null, gross };
}

/**
 * 시트 행 파싱 → 미리보기.
 * 빈 합계·빈 홀 행은 건너뛴다(미입력).
 */
export function parseBulkExcelSheet(
  rawRows: readonly (readonly unknown[])[],
  roster: readonly BulkExcelRosterMember[],
  holes: 9 | 18,
): BulkExcelParseResult {
  if (!rawRows.length) return { ok: false, reason: 'empty' };
  const rows = rawRows.map((r) => [...r]);
  const headerIdx = findHeaderRow(rows);
  if (headerIdx < 0) return { ok: false, reason: 'header' };

  const header = rows[headerIdx] ?? [];
  const holeCountInHeader = Math.max(0, header.length - HEADER_COLS);
  if (holeCountInHeader !== 0 && holeCountInHeader !== holes) {
    // 홀 열이 있으면 holes와 일치해야 함. 없으면 합계만 양식.
    if (holeCountInHeader !== 9 && holeCountInHeader !== 18) {
      return { ok: false, reason: 'holes' };
    }
  }
  const effectiveHoles: 9 | 18 =
    holeCountInHeader === 9 || holeCountInHeader === 18 ? holeCountInHeader : holes;

  let holePars: (number | null)[] = Array.from({ length: effectiveHoles }, () => null);
  let dataStart = headerIdx + 1;
  const maybePar = rows[headerIdx + 1];
  if (maybePar && cellStr(maybePar[0]) === BULK_EXCEL_HEADERS.parLabel) {
    holePars = Array.from({ length: effectiveHoles }, (_, i) => cellNum(maybePar[HEADER_COLS + i]));
    dataStart = headerIdx + 2;
  }

  const out: BulkExcelPreviewRow[] = [];
  for (let i = dataStart; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const name = cellStr(r[0]);
    const memberId = cellStr(r[1]);
    const grossRaw = cellNum(r[4]);
    const holeCells = Array.from({ length: effectiveHoles }, (_, h) => cellNum(r[HEADER_COLS + h]));

    const allHolesEmpty = holeCells.every((x) => x == null);
    if (!name.length && grossRaw == null && allHolesEmpty) continue;
    // 이름만 있고 점수 없음 → 미입력 스킵
    if (grossRaw == null && allHolesEmpty) continue;

    const userId = resolveMember(memberId, name, roster);
    const classified = classifyRow({
      userId,
      gross: grossRaw,
      holeScores: holeCells,
      holes: effectiveHoles,
    });

    const scores = classified.holeScores;
    const outSum =
      scores != null ? scores.slice(0, Math.min(9, scores.length)).reduce((a, b) => a + b, 0) : null;
    const inSum =
      scores != null && scores.length > 9
        ? scores.slice(9).reduce((a, b) => a + b, 0)
        : scores != null && effectiveHoles === 9
          ? null
          : null;

    out.push({
      rowIndex: i + 1,
      name: name || '(이름 없음)',
      userId,
      gross: classified.gross,
      holeScores: classified.holeScores,
      outSum,
      inSum,
      status: classified.status,
    });
  }

  return { ok: true, rows: out, holePars };
}

/** 저장 가능한 행만 (status=ok). */
export function bulkExcelSavableRows(
  rows: readonly BulkExcelPreviewRow[],
): BulkExcelPreviewRow[] {
  return rows.filter((r) => r.status === 'ok' && r.userId != null && r.gross != null);
}
