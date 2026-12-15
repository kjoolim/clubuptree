/**
 * 웹 PWA용 .xlsx 생성·파싱.
 * SheetJS 0.20.3 (공식 CDN tarball) — npm 0.18.x CVE 회피. CLU-181
 */
import {
  BULK_EXCEL_MAX_BYTES,
  buildBulkExcelSheetRows,
  parseBulkExcelSheet,
  validateBulkExcelByteSize,
  validateBulkExcelSheetCount,
  type BulkExcelMeta,
  type BulkExcelParseResult,
  type BulkExcelRosterMember,
} from '@clubuptree/core';
import * as XLSX from 'xlsx';

const SHEET_NAME = 'scorecard';

/** 수식·스타일·외부의존 없이 값만 읽기 */
const SAFE_READ_OPTS: XLSX.ParsingOptions = {
  type: 'array',
  cellFormula: false,
  cellHTML: false,
  cellStyles: false,
  cellDates: false,
  sheetStubs: false,
  bookVBA: false,
  bookFiles: false,
  bookDeps: false,
};

/** .xlsx는 ZIP(PK). CSV/SYLK 등 타 포맷 자동 추정 차단 */
function isZipMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 4) return false;
  const u8 = new Uint8Array(buf);
  return u8[0] === 0x50 && u8[1] === 0x4b;
}

export function buildBulkExcelWorkbook(
  roster: readonly BulkExcelRosterMember[],
  meta: BulkExcelMeta,
): ArrayBuffer {
  const rows = buildBulkExcelSheetRows(roster, meta);
  const ws = XLSX.utils.aoa_to_sheet(rows);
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
  try {
    const data = file instanceof File ? await file.arrayBuffer() : file;
    const sizeFail = validateBulkExcelByteSize(data.byteLength);
    if (sizeFail) return { ok: false, reason: sizeFail };

    // File.size가 있더라도 arrayBuffer 기준으로 재확인 (상한 상수 노출용)
    if (file instanceof File && file.size > BULK_EXCEL_MAX_BYTES) {
      return { ok: false, reason: 'too_large' };
    }

    if (!isZipMagic(data)) {
      return { ok: false, reason: 'unreadable' };
    }

    const wb = XLSX.read(data, SAFE_READ_OPTS);
    const sheetFail = validateBulkExcelSheetCount(wb.SheetNames.length);
    if (sheetFail) return { ok: false, reason: sheetFail };

    const name = wb.SheetNames[0];
    if (!name) return { ok: false, reason: 'empty' };
    const sheet = wb.Sheets[name];
    if (!sheet) return { ok: false, reason: 'empty' };

    const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
      blankrows: false,
    });
    return parseBulkExcelSheet(rows, roster, holes);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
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
