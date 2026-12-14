/**
 * 골프 스코어카드 계산 (T-048a / FR-B10·B14, SCR-203·204, CLU-179).
 * OUT(1~9)·IN(10~18)·TOT, 파 대비, 홀 마크(버디↓○ / 이글↓○○ / 보기□ / 더블↑□□).
 */

export type HoleMark = "eagle_or_better" | "birdie" | "par" | "bogey" | "double_or_worse";

export type HoleCell = {
  hole: number;
  strokes: number;
  par: number | null;
  vsPar: number | null;
  mark: HoleMark | null;
};

export type ScorecardBlock = {
  label: "OUT" | "IN";
  holes: HoleCell[];
  strokes: number;
  par: number | null;
  vsPar: number | null;
};

export type Scorecard = {
  holes: HoleCell[];
  out: ScorecardBlock;
  in: ScorecardBlock | null;
  tot: { strokes: number; par: number | null; vsPar: number | null };
};

export type HoleScoreSummary = {
  birdies: number;
  pars: number;
  bogeys: number;
  /** 더블 보기 이상 (refresh/Scorecard 요약) */
  doubles: number;
};

const HOLE_STROKE_MIN = 1;
const HOLE_STROKE_MAX = 15;
/** 홀 파 허용값 (DB golf_hole_pars_ok와 동일: 3~6) */
const PAR_VALUES = new Set([3, 4, 5, 6]);

/** 홀 타수 범위 (RPC와 동일: 1~15) */
export function isValidHoleStroke(n: number): boolean {
  return Number.isInteger(n) && n >= HOLE_STROKE_MIN && n <= HOLE_STROKE_MAX;
}

/**
 * hole_scores 검증. ok면 합계=gross·길이=holes·각 1~15.
 * null/undefined는 "홀별 없음"으로 허용.
 */
export function validateHoleScores(
  holeScores: readonly number[] | null | undefined,
  holes: 9 | 18,
  gross: number,
): { ok: true } | { ok: false; reason: "length" | "stroke" | "sum" } {
  if (holeScores == null) return { ok: true };
  if (holeScores.length !== holes) return { ok: false, reason: "length" };
  if (!holeScores.every(isValidHoleStroke)) return { ok: false, reason: "stroke" };
  const sum = holeScores.reduce((a, b) => a + b, 0);
  if (sum !== gross) return { ok: false, reason: "sum" };
  return { ok: true };
}

/**
 * hole_pars 검증. null/undefined = 파 미상(허용).
 * 있으면 길이=holes, 원소∈{3,4,5,6}, 합=par.
 */
export function validateHolePars(
  holePars: readonly number[] | null | undefined,
  holes: 9 | 18,
  par: number,
): { ok: true } | { ok: false; reason: "length" | "value" | "sum" } {
  if (holePars == null) return { ok: true };
  if (holePars.length !== holes) return { ok: false, reason: "length" };
  if (!holePars.every((p) => Number.isInteger(p) && PAR_VALUES.has(p))) {
    return { ok: false, reason: "value" };
  }
  const sum = holePars.reduce((a, b) => a + b, 0);
  if (sum !== par) return { ok: false, reason: "sum" };
  return { ok: true };
}

/** 홀별 기본 타수: 그 홀 파, 없으면 4 */
export function defaultHoleStroke(par: number | null | undefined): number {
  if (par === 3 || par === 4 || par === 5 || par === 6) return par;
  return 4;
}

export type HoleQuickKind = "birdie" | "par" | "bogey" | "double" | "plus3";

/** 빠른 버튼(파 기준). 파 미상이면 기본 4. 결과는 1~15로 클램프 */
export function strokeForQuickMark(
  par: number | null | undefined,
  kind: HoleQuickKind,
): number {
  const base = defaultHoleStroke(par);
  const raw =
    kind === "birdie"
      ? base - 1
      : kind === "par"
        ? base
        : kind === "bogey"
          ? base + 1
          : kind === "double"
            ? base + 2
            : base + 3;
  return Math.min(HOLE_STROKE_MAX, Math.max(HOLE_STROKE_MIN, raw));
}

/**
 * 1홀~throughIndex(포함)까지 누적 오버파. 파 미상 홀은 건너뜀.
 * 집계할 파가 하나도 없으면 null.
 */
export function cumulativeVsPar(
  holeScores: readonly number[],
  holePars: readonly number[] | null | undefined,
  throughIndex: number,
): number | null {
  if (holePars == null) return null;
  let sum = 0;
  let counted = 0;
  const end = Math.min(throughIndex, holeScores.length - 1, holePars.length - 1);
  for (let i = 0; i <= end; i += 1) {
    const par = holePars[i];
    const strokes = holeScores[i];
    if (par == null || strokes == null || !Number.isInteger(par)) continue;
    sum += strokes - par;
    counted += 1;
  }
  return counted === 0 ? null : sum;
}

/** 파 대비 타수 → 마크. 파 미상이면 null */
export function holeMark(strokes: number, par: number | null): HoleMark | null {
  if (par == null || !Number.isInteger(par)) return null;
  const d = strokes - par;
  if (d <= -2) return "eagle_or_better";
  if (d === -1) return "birdie";
  if (d === 0) return "par";
  if (d === 1) return "bogey";
  return "double_or_worse";
}

/** 화면 표시용 기호 (색만으로 구분 금지 — 모양 필수). 이글·더블은 이중 기호 */
export function holeMarkGlyph(mark: HoleMark | null): string {
  switch (mark) {
    case "eagle_or_better":
      return "○○";
    case "birdie":
      return "○";
    case "bogey":
      return "□";
    case "double_or_worse":
      return "□□";
    default:
      return "";
  }
}

function cell(hole: number, strokes: number, par: number | null): HoleCell {
  const vsPar = par == null ? null : strokes - par;
  return { hole, strokes, par, vsPar, mark: holeMark(strokes, par) };
}

function block(
  label: "OUT" | "IN",
  cells: HoleCell[],
): ScorecardBlock {
  const strokes = cells.reduce((a, c) => a + c.strokes, 0);
  const known = cells.every((c) => c.par != null);
  const par = known ? cells.reduce((a, c) => a + (c.par as number), 0) : null;
  const vsPar = par == null ? null : strokes - par;
  return { label, holes: cells, strokes, par, vsPar };
}

/**
 * 홀별 타수 + (선택) 홀별 파 → OUT/IN/TOT 스코어카드.
 * holePars 길이가 holes와 다르거나 없으면 파 미상.
 */
export function buildScorecard(
  holeScores: readonly number[],
  holePars: readonly number[] | null | undefined = null,
): Scorecard {
  const n = holeScores.length;
  const pars =
    holePars != null && holePars.length === n
      ? holePars
      : null;

  const holes: HoleCell[] = holeScores.map((strokes, i) =>
    cell(i + 1, strokes, pars ? pars[i]! : null),
  );

  const outCells = holes.slice(0, Math.min(9, n));
  const inCells = n > 9 ? holes.slice(9) : [];
  const out = block("OUT", outCells);
  const inBlock = inCells.length > 0 ? block("IN", inCells) : null;
  const totStrokes = holes.reduce((a, c) => a + c.strokes, 0);
  const totParKnown = holes.every((c) => c.par != null);
  const totPar = totParKnown ? holes.reduce((a, c) => a + (c.par as number), 0) : null;

  return {
    holes,
    out,
    in: inBlock,
    tot: {
      strokes: totStrokes,
      par: totPar,
      vsPar: totPar == null ? null : totStrokes - totPar,
    },
  };
}

/** 홀별이 있을 때 버디·파·보기·더블+ 수 (FR-B14 P1 일부 · SCR-204). 파 미상 홀은 세지 않음 */
export function summarizeHoleScores(
  holeScores: readonly number[],
  holePars: readonly number[] | null | undefined,
): HoleScoreSummary {
  const card = buildScorecard(holeScores, holePars);
  let birdies = 0;
  let pars = 0;
  let bogeys = 0;
  let doubles = 0;
  for (const h of card.holes) {
    if (h.mark === "birdie" || h.mark === "eagle_or_better") birdies += 1;
    else if (h.mark === "par") pars += 1;
    else if (h.mark === "bogey") bogeys += 1;
    else if (h.mark === "double_or_worse") doubles += 1;
  }
  return { birdies, pars, bogeys, doubles };
}

/** front(+back) course hole_pars를 라운드 홀 수에 맞게 이어 붙임. 하나라도 없으면 null(파 미상) */
export function combineHolePars(
  front: readonly number[] | null | undefined,
  back: readonly number[] | null | undefined,
  holes: 9 | 18,
): number[] | null {
  if (holes === 9) {
    if (front == null || front.length !== 9) return null;
    return [...front];
  }
  if (front == null || front.length !== 9) return null;
  if (back == null || back.length !== 9) return null;
  return [...front, ...back];
}
