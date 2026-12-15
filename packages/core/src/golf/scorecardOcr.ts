/**
 * OCR 결과 → 일괄 미리보기 행 (CLU-182). 엑셀과 같은 검증 경로.
 */
import {
  type BulkExcelPreviewRow,
  type BulkExcelRosterMember,
  type BulkExcelRowStatus,
} from './bulkExcel.js';
import { isValidHoleStroke } from './scorecard.js';

export type ScorecardOcrHole = number | null;

export type ScorecardOcrRow = {
  name: string;
  holes: readonly ScorecardOcrHole[];
  out?: number | null;
  in?: number | null;
  total?: number | null;
  confidence?: {
    name?: number;
    total?: number;
    holes?: readonly number[];
  };
};

const LOW_CONFIDENCE = 0.7;

function normalizeName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

function resolveMember(
  name: string,
  roster: readonly BulkExcelRosterMember[],
): string | null {
  const key = normalizeName(name);
  if (!key.length) return null;
  const matches = roster.filter((m) => normalizeName(m.name) === key);
  if (matches.length === 1) return matches[0]!.userId;
  return null;
}

function minConfidence(c: ScorecardOcrRow['confidence']): number {
  if (!c) return 1;
  const vals: number[] = [];
  if (c.name != null) vals.push(c.name);
  if (c.total != null) vals.push(c.total);
  if (c.holes) vals.push(...c.holes.filter((x) => Number.isFinite(x)));
  if (!vals.length) return 1;
  return Math.min(...vals);
}

/**
 * OCR 행을 엑셀 미리보기와 동일 상태 체계로 변환.
 * 낮은 신뢰도 → needs_review (확인 필요).
 */
export function mapOcrRowsToBulkPreview(
  ocrRows: readonly ScorecardOcrRow[],
  roster: readonly BulkExcelRosterMember[],
  holes: 9 | 18,
): BulkExcelPreviewRow[] {
  const out: BulkExcelPreviewRow[] = [];
  for (let i = 0; i < ocrRows.length; i++) {
    const row = ocrRows[i]!;
    const holeCells = Array.from({ length: holes }, (_, h) => {
      const v = row.holes[h];
      return v == null ? null : v;
    });
    const allEmpty = holeCells.every((x) => x == null);
    const allFilled = holeCells.every((x) => x != null);
    let gross = row.total ?? null;
    let holeScores: number[] | null = null;
    let status: BulkExcelRowStatus = 'ok';

    const userId = resolveMember(row.name, roster);
    const lowConf = minConfidence(row.confidence) < LOW_CONFIDENCE;

    if (!allEmpty && !allFilled) {
      status = 'range_error';
    } else if (!allEmpty) {
      if (!holeCells.every((x) => x != null && isValidHoleStroke(x))) {
        status = 'range_error';
      } else {
        holeScores = holeCells as number[];
        const sum = holeScores.reduce((a, b) => a + b, 0);
        if (gross == null) gross = sum;
        if (gross !== sum) status = 'sum_mismatch';
        else if (userId == null) status = 'name_confirm';
        else if (lowConf) status = 'needs_review';
        else status = 'ok';
      }
    } else {
      if (gross == null || !Number.isInteger(gross) || gross < 18 || gross > 200) {
        status = 'range_error';
      } else if (userId == null) {
        status = 'name_confirm';
      } else if (lowConf) {
        status = 'needs_review';
      } else {
        status = 'ok';
      }
    }

    const scores = holeScores;
    out.push({
      rowIndex: i + 1,
      name: row.name || '(이름 없음)',
      userId,
      gross: Number.isFinite(gross as number) ? (gross as number) : null,
      holeScores: scores,
      outSum:
        scores != null
          ? scores.slice(0, Math.min(9, scores.length)).reduce((a, b) => a + b, 0)
          : row.out ?? null,
      inSum:
        scores != null && scores.length > 9
          ? scores.slice(9).reduce((a, b) => a + b, 0)
          : row.in ?? null,
      status,
    });
  }
  return out;
}

/** 사용자가 수정한 미리보기 행 재분류 (확인 필요 해제). */
export function reclassifyBulkPreviewRow(
  row: BulkExcelPreviewRow,
  holes: 9 | 18,
  opts?: { markReviewed?: boolean },
): BulkExcelPreviewRow {
  const { userId, gross, holeScores } = row;
  let status: BulkExcelRowStatus = 'ok';
  if (holeScores != null) {
    if (holeScores.length !== holes || !holeScores.every(isValidHoleStroke)) {
      status = 'range_error';
    } else {
      const sum = holeScores.reduce((a, b) => a + b, 0);
      if (gross == null || gross !== sum) status = 'sum_mismatch';
      else if (userId == null) status = 'name_confirm';
      else if (row.status === 'needs_review' && !opts?.markReviewed) status = 'needs_review';
      else status = 'ok';
    }
  } else if (gross == null || !Number.isInteger(gross) || gross < 18 || gross > 200) {
    status = 'range_error';
  } else if (userId == null) {
    status = 'name_confirm';
  } else if (row.status === 'needs_review' && !opts?.markReviewed) {
    status = 'needs_review';
  } else {
    status = 'ok';
  }
  return { ...row, status };
}
