import {
  BULK_EXCEL_MAX_BYTES,
  BULK_EXCEL_MAX_COLS,
  BULK_EXCEL_MAX_ROWS,
} from '@clubuptree/core';
import * as XLSX from 'xlsx';

import { buildBulkExcelWorkbook, parseBulkExcelFile } from '../bulkExcelFile';

const roster = [
  { userId: '11111111-1111-4111-8111-111111111111', name: '김민수' },
];

function workbookToBuffer(wb: XLSX.WorkBook): ArrayBuffer {
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

describe('bulkExcelFile 방어', () => {
  it('정상 양식을 파싱한다', async () => {
    const buf = buildBulkExcelWorkbook(roster, {
      holes: 9,
      holePars: Array(9).fill(4),
    });
    // 합계만 채운 시트로 다시 씀
    const wb = XLSX.read(buf, { type: 'array', cellFormula: false });
    const name = wb.SheetNames[0]!;
    const aoa = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets[name]!, {
      header: 1,
      defval: '',
    });
    aoa[2] = [roster[0]!.name, roster[0]!.userId, '', '', 85, ...Array(9).fill('')];
    wb.Sheets[name] = XLSX.utils.aoa_to_sheet(aoa);
    const out = await parseBulkExcelFile(workbookToBuffer(wb), roster, 9);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]?.status).toBe('ok');
    expect(out.rows[0]?.gross).toBe(85);
  });

  it('깨진 파일은 unreadable', async () => {
    const junk = new TextEncoder().encode('not-an-xlsx').buffer;
    const out = await parseBulkExcelFile(junk, roster, 18);
    expect(out).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('2MB 초과는 too_large', async () => {
    const huge = new ArrayBuffer(BULK_EXCEL_MAX_BYTES + 1);
    const out = await parseBulkExcelFile(huge, roster, 18);
    expect(out).toEqual({ ok: false, reason: 'too_large' });
  });

  it('시트 2개는 too_many_sheets', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['이름']]), 'a');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['이름']]), 'b');
    const out = await parseBulkExcelFile(workbookToBuffer(wb), roster, 18);
    expect(out).toEqual({ ok: false, reason: 'too_many_sheets' });
  });

  it('행 초과는 too_many_rows', async () => {
    const rows = Array.from({ length: BULK_EXCEL_MAX_ROWS + 1 }, (_, i) =>
      i === 0 ? ['이름', '_member_id', '전반', '후반', '합계'] : ['x', '', '', '', '80'],
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'scorecard');
    const out = await parseBulkExcelFile(workbookToBuffer(wb), roster, 18);
    expect(out).toEqual({ ok: false, reason: 'too_many_rows' });
  });

  it('열 초과는 too_many_cols', async () => {
    const header = Array.from({ length: BULK_EXCEL_MAX_COLS + 1 }, (_, i) =>
      i === 0 ? '이름' : String(i),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header]), 'scorecard');
    const out = await parseBulkExcelFile(workbookToBuffer(wb), roster, 18);
    expect(out).toEqual({ ok: false, reason: 'too_many_cols' });
  });
});
