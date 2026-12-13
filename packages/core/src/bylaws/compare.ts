/**
 * 회칙 조 단위 비교 (T-064, FR-F03, 08 TC-CORE-BY-04).
 * 같은 `number`(제n조)끼리 맞춰 추가·삭제·변경을 가른다.
 */

export type BylawArticleRef = {
  number: string;
  title: string;
  body: string;
  chapter?: string | null;
};

export type BylawDiffKind = "added" | "removed" | "changed" | "unchanged";

export type BylawDiffRow = {
  kind: BylawDiffKind;
  number: string;
  before?: BylawArticleRef;
  after?: BylawArticleRef;
};

function keyOf(number: string): string {
  return number.replace(/\s+/g, "");
}

function articleN(number: string): number {
  return Number(/(\d+)/.exec(number)?.[1] ?? Number.MAX_SAFE_INTEGER);
}

function same(a: BylawArticleRef, b: BylawArticleRef): boolean {
  return (
    a.title === b.title &&
    a.body === b.body &&
    (a.chapter ?? null) === (b.chapter ?? null)
  );
}

export function compareBylawArticles(
  from: readonly BylawArticleRef[],
  to: readonly BylawArticleRef[],
): BylawDiffRow[] {
  const before = new Map<string, BylawArticleRef>();
  const after = new Map<string, BylawArticleRef>();
  for (const a of from) before.set(keyOf(a.number), a);
  for (const a of to) after.set(keyOf(a.number), a);

  const keys = new Set([...before.keys(), ...after.keys()]);
  const rows: BylawDiffRow[] = [];
  for (const k of keys) {
    const b = before.get(k);
    const a = after.get(k);
    if (b && !a) {
      rows.push({ kind: "removed", number: b.number, before: b });
    } else if (!b && a) {
      rows.push({ kind: "added", number: a.number, after: a });
    } else if (b && a) {
      rows.push({
        kind: same(b, a) ? "unchanged" : "changed",
        number: a.number,
        before: b,
        after: a,
      });
    }
  }

  rows.sort((x, y) => {
    const dn = articleN(x.number) - articleN(y.number);
    if (dn !== 0) return dn;
    return x.number.localeCompare(y.number, "ko");
  });
  return rows;
}
