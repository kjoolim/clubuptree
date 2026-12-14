/**
 * 웹 PWA용 .xlsx 생성·파싱 (SheetJS CE · Apache-2.0). CLU-181
 */
import {
  buildBulkExcelSheetRows,
  parseBulkExcelSheet,
  type BulkExcelMeta,
  type BulkExcelParseResult,
  type BulkExcelRosterMember,
} from '@clubuptree/core';
import * as XLSX from 'xlsx';

const SHEET_NAME = 'scorecard';

export function buildBulkExcelWorkbook(
  roster: readonly BulkExcelRosterMember[],
  meta: BulkExcelMeta,
): ArrayBuffer {
  const rows = buildBulkExcelSheetRows(roster, meta);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  // member_id 열 숨김 (B)
  if (!ws['!cols']) ws['!cols'] = [];
  ws['!cols'][1] = { hidden: true, wch: 36 };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

export function downloadBulkExcelTemplate(
  roster: readonly BulkExcelRosterMember[],
  meta: BulkExcelMeta,
  filename = 'scorecard-template.xlsx',
): void {
  if (typeof document === 'undefined') {
    throw new Error('WEB_ONLY');
  }
  const buf = buildBulkExcelWorkbook(roster, meta);
  const blob = new Blob([new Uint8Array(buf)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function parseBulkExcelFile(
  file: File | ArrayBuffer,
  roster: readonly BulkExcelRosterMember[],
  holes: 9 | 18,
): Promise<BulkExcelParseResult> {
  const data = file instanceof File ? await file.arrayBuffer() : file;
  const wb = XLSX.read(data, { type: 'array' });
  const name = wb.SheetNames[0];
  if (!name) return { ok: false, reason: 'empty' };
  const sheet = wb.Sheets[name];
  if (!sheet) return { ok: false, reason: 'empty' };
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  return parseBulkExcelSheet(rows, roster, holes);
}

export function pickExcelFile(): Promise<File | null> {
  if (typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept =
      '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    input.style.display = 'none';
    const cleanup = () => input.remove();
    input.addEventListener('change', () => {
      const file = input.files?.[0] ?? null;
      cleanup();
      resolve(file);
    });
    window.addEventListener(
      'focus',
      () => {
        window.setTimeout(() => {
          if (!input.files?.length) {
            cleanup();
            resolve(null);
          }
        }, 400);
      },
      { once: true },
    );
    document.body.appendChild(input);
    input.click();
  });
}
