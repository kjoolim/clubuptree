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

export type BulkExcelRowStatus =
  | 'ok'
  | 'name_confirm'
  | 'sum_mismatch'
  | 'range_error'
  /** OCR 신뢰도 낮음 — 사용자 확인 후 저장 */
  | 'needs_review';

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

export type BulkExcelFailReason =
  | 'empty'
  | 'header'
  | 'holes'
  | 'too_large'
  | 'too_many_sheets'
  | 'too_many_rows'
  | 'too_many_cols'
  | 'cell_too_long'
  | 'unreadable';

export type BulkExcelParseResult =
  | { ok: true; rows: BulkExcelPreviewRow[]; holePars: (number | null)[] }
  | { ok: false; reason: BulkExcelFailReason };

/** 업로드 파일 상한 (앱에서 byteLength 검사) */
export const BULK_EXCEL_MAX_BYTES = 2 * 1024 * 1024;
export const BULK_EXCEL_MAX_SHEETS = 1;
export const BULK_EXCEL_MAX_ROWS = 200;
export const BULK_EXCEL_MAX_COLS = 40;
export const BULK_EXCEL_MAX_CELL_CHARS = 200;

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
  let s: string;
  if (typeof v === 'string') s = v.trim();
  else if (typeof v === 'number' && Number.isFinite(v)) s = String(v);
  else s = String(v).trim();
  if (s.length > BULK_EXCEL_MAX_CELL_CHARS) {
    return s.slice(0, BULK_EXCEL_MAX_CELL_CHARS);
  }
  return s;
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

/**
 * 행·열·셀 길이 검사. 통과 시 셀 문자열을 상한으로 자른 격자 반환.
 */
export function validateBulkExcelGrid(
  rawRows: readonly (readonly unknown[])[],
):
  | { ok: true; rows: unknown[][] }
  | { ok: false; reason: Extract<BulkExcelFailReason, 'empty' | 'too_many_rows' | 'too_many_cols' | 'cell_too_long'> } {
  if (!rawRows.length) return { ok: false, reason: 'empty' };
  if (rawRows.length > BULK_EXCEL_MAX_ROWS) {
    return { ok: false, reason: 'too_many_rows' };
  }
  const out: unknown[][] = [];
  for (const row of rawRows) {
    const cells = [...row];
    if (cells.length > BULK_EXCEL_MAX_COLS) {
      return { ok: false, reason: 'too_many_cols' };
    }
    const sanitized: unknown[] = [];
    for (const cell of cells) {
      if (typeof cell === 'string' && cell.length > BULK_EXCEL_MAX_CELL_CHARS) {
        return { ok: false, reason: 'cell_too_long' };
      }
      if (cell != null && typeof cell !== 'string' && typeof cell !== 'number') {
        const asStr = String(cell);
        if (asStr.length > BULK_EXCEL_MAX_CELL_CHARS) {
          return { ok: false, reason: 'cell_too_long' };
        }
      }
      sanitized.push(cell);
    }
    out.push(sanitized);
  }
  return { ok: true, rows: out };
}

/** 업로드 바이트 상한 검사 (File/ArrayBuffer). */
export function validateBulkExcelByteSize(byteLength: number): BulkExcelFailReason | null {
  if (!Number.isFinite(byteLength) || byteLength <= 0) return 'empty';
  if (byteLength > BULK_EXCEL_MAX_BYTES) return 'too_large';
  return null;
}

/** 시트 개수 상한 (1개). */
export function validateBulkExcelSheetCount(sheetCount: number): BulkExcelFailReason | null {
  if (sheetCount < 1) return 'empty';
  if (sheetCount > BULK_EXCEL_MAX_SHEETS) return 'too_many_sheets';
  return null;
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
  const pars = [...meta.holePars.slice(0, holes)];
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
  const grid = validateBulkExcelGrid(rawRows);
  if (!grid.ok) return grid;

  const rows = grid.rows;
  const headerIdx = findHeaderRow(rows);
  if (headerIdx < 0) return { ok: false, reason: 'header' };

  const header = rows[headerIdx] ?? [];
  const holeCountInHeader = Math.max(0, header.length - HEADER_COLS);
  if (holeCountInHeader !== 0 && holeCountInHeader !== holes) {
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
      scores != null && scores.length > 9 ? scores.slice(9).reduce((a, b) => a + b, 0) : null;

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
