import { describe, expect, it } from 'vitest';

import {
  BULK_EXCEL_HEADERS,
  BULK_EXCEL_MAX_BYTES,
  BULK_EXCEL_MAX_CELL_CHARS,
  BULK_EXCEL_MAX_COLS,
  BULK_EXCEL_MAX_ROWS,
  buildBulkExcelSheetRows,
  bulkExcelSavableRows,
  parseBulkExcelSheet,
  validateBulkExcelByteSize,
  validateBulkExcelGrid,
  validateBulkExcelSheetCount,
} from './bulkExcel.js';

const roster = [
  { userId: '11111111-1111-4111-8111-111111111111', name: '김민수' },
  { userId: '22222222-2222-4222-8222-222222222222', name: '이서연' },
];

const pars18 = Array.from({ length: 18 }, () => 4);

describe('buildBulkExcelSheetRows', () => {
  it('헤더·파 행·회원ID를 채운다', () => {
    const rows = buildBulkExcelSheetRows(roster, {
      holes: 18,
      holePars: pars18,
      frontCourseName: 'OUT',
      backCourseName: 'IN',
    });
    expect(rows[0]?.[0]).toBe(BULK_EXCEL_HEADERS.name);
    expect(rows[0]?.[1]).toBe(BULK_EXCEL_HEADERS.memberId);
    expect(rows[0]?.slice(5)).toHaveLength(18);
    expect(rows[1]?.[0]).toBe(BULK_EXCEL_HEADERS.parLabel);
    expect(rows[1]?.[2]).toBe('OUT');
    expect(rows[2]?.[0]).toBe('김민수');
    expect(rows[2]?.[1]).toBe(roster[0]!.userId);
  });
});

describe('parseBulkExcelSheet', () => {
  it('정상 홀별 행은 ok', () => {
    const sheet = buildBulkExcelSheetRows(roster, { holes: 9, holePars: Array(9).fill(4) });
    const holes = Array.from({ length: 9 }, () => 4);
    sheet[2] = [roster[0]!.name, roster[0]!.userId, '', '', '36', ...holes.map(String)];
    const parsed = parseBulkExcelSheet(sheet, roster, 9);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.status).toBe('ok');
    expect(parsed.rows[0]?.holeScores).toEqual(holes);
    expect(parsed.rows[0]?.outSum).toBe(36);
  });

  it('홀 칸이 비면 합계만으로 ok', () => {
    const sheet = buildBulkExcelSheetRows(roster, { holes: 18, holePars: pars18 });
    sheet[2] = [roster[0]!.name, roster[0]!.userId, '', '', '85', ...Array(18).fill('')];
    const parsed = parseBulkExcelSheet(sheet, roster, 18);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows[0]?.status).toBe('ok');
    expect(parsed.rows[0]?.holeScores).toBeNull();
    expect(parsed.rows[0]?.gross).toBe(85);
  });

  it('이름 불일치면 name_confirm', () => {
    const sheet = buildBulkExcelSheetRows(roster, { holes: 18, holePars: pars18 });
    sheet[2] = ['모르는사람', '', '', '', '80', ...Array(18).fill('')];
    const parsed = parseBulkExcelSheet(sheet, roster, 18);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows[0]?.status).toBe('name_confirm');
    expect(parsed.rows[0]?.userId).toBeNull();
  });

  it('홀 합≠합계면 sum_mismatch', () => {
    const sheet = buildBulkExcelSheetRows(roster, { holes: 9, holePars: Array(9).fill(4) });
    const holes = Array.from({ length: 9 }, () => 4);
    sheet[2] = [roster[0]!.name, roster[0]!.userId, '', '', '40', ...holes.map(String)];
    const parsed = parseBulkExcelSheet(sheet, roster, 9);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows[0]?.status).toBe('sum_mismatch');
  });

  it('범위 밖 타수는 range_error', () => {
    const sheet = buildBulkExcelSheetRows(roster, { holes: 9, holePars: Array(9).fill(4) });
    const holes = [4, 4, 4, 4, 4, 4, 4, 4, 16];
    sheet[2] = [roster[0]!.name, roster[0]!.userId, '', '', '48', ...holes.map(String)];
    const parsed = parseBulkExcelSheet(sheet, roster, 9);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows[0]?.status).toBe('range_error');
  });

  it('깨진 헤더는 header 오류', () => {
    const parsed = parseBulkExcelSheet([['a', 'b']], roster, 18);
    expect(parsed).toEqual({ ok: false, reason: 'header' });
  });

  it('빈 시트는 empty', () => {
    expect(parseBulkExcelSheet([], roster, 18)).toEqual({ ok: false, reason: 'empty' });
  });

  it('행 초과는 too_many_rows', () => {
    const rows = Array.from({ length: BULK_EXCEL_MAX_ROWS + 1 }, () => ['x']);
    expect(parseBulkExcelSheet(rows, roster, 18)).toEqual({
      ok: false,
      reason: 'too_many_rows',
    });
  });

  it('열 초과는 too_many_cols', () => {
    const row = Array.from({ length: BULK_EXCEL_MAX_COLS + 1 }, () => '1');
    expect(parseBulkExcelSheet([row], roster, 18)).toEqual({
      ok: false,
      reason: 'too_many_cols',
    });
  });

  it('셀 문자열 초과는 cell_too_long', () => {
    const long = '가'.repeat(BULK_EXCEL_MAX_CELL_CHARS + 1);
    expect(parseBulkExcelSheet([['이름', long]], roster, 18)).toEqual({
      ok: false,
      reason: 'cell_too_long',
    });
  });

  it('이름만으로 매칭한다', () => {
    const sheet = [
      ['이름', '_member_id', '전반', '후반', '합계', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
      ['파', '', '', '', '', '4', '4', '4', '4', '4', '4', '4', '4', '4'],
      ['이서연', '', '', '', '40', ...Array(9).fill('')],
    ];
    const parsed = parseBulkExcelSheet(sheet, roster, 9);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.rows[0]?.userId).toBe(roster[1]!.userId);
    expect(parsed.rows[0]?.status).toBe('ok');
  });
});

describe('bulkExcelSavableRows', () => {
  it('ok 행만 남긴다', () => {
    const rows = bulkExcelSavableRows([
      {
        rowIndex: 3,
        name: 'a',
        userId: roster[0]!.userId,
        gross: 80,
        holeScores: null,
        outSum: null,
        inSum: null,
        status: 'ok',
      },
      {
        rowIndex: 4,
        name: 'b',
        userId: null,
        gross: 80,
        holeScores: null,
        outSum: null,
        inSum: null,
        status: 'name_confirm',
      },
    ]);
    expect(rows).toHaveLength(1);
  });
});

describe('validateBulkExcel limits', () => {
  it('바이트 상한을 거부한다', () => {
    expect(validateBulkExcelByteSize(0)).toBe('empty');
    expect(validateBulkExcelByteSize(BULK_EXCEL_MAX_BYTES + 1)).toBe('too_large');
    expect(validateBulkExcelByteSize(100)).toBeNull();
  });

  it('시트 개수 상한을 거부한다', () => {
    expect(validateBulkExcelSheetCount(0)).toBe('empty');
    expect(validateBulkExcelSheetCount(2)).toBe('too_many_sheets');
    expect(validateBulkExcelSheetCount(1)).toBeNull();
  });

  it('validateBulkExcelGrid가 행 초과를 거부한다', () => {
    const rows = Array.from({ length: BULK_EXCEL_MAX_ROWS + 1 }, () => ['a']);
    expect(validateBulkExcelGrid(rows)).toEqual({ ok: false, reason: 'too_many_rows' });
  });
});
