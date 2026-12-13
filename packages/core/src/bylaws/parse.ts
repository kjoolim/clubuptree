/**
 * 회칙 붙여넣기 자동 분리 (T-064, FR-F02, 08 TC-CORE-BY).
 * `제n장` · `제n조(제목)` 패턴. 띄어쓰기 변형을 허용한다.
 */

export type BylawArticleDraft = {
  chapter: string | null;
  ord: number;
  number: string;
  title: string;
  body: string;
};

export type BylawParseWarningCode =
  | "duplicate_number"
  | "missing_number"
  | "empty_body"
  | "missing_title";

export type BylawParseWarning = {
  code: BylawParseWarningCode;
  articleNumber?: string;
};

export type BylawParseResult = {
  articles: BylawArticleDraft[];
  warnings: BylawParseWarning[];
};

const CHAPTER_RE = /^제\s*(\d+)\s*장(?:\s+(.*))?$/u;
const ARTICLE_RE = /^제\s*(\d+)\s*조(?:\s*\(([^)]*)\))?(?:\s*(.*))?$/u;

function articleNumber(n: number): string {
  return `제${n}조`;
}

function chapterHeading(n: number, title: string): string {
  const t = title.trim();
  return t ? `제${n}장 ${t}` : `제${n}장`;
}

export function parseBylawText(text: string): BylawParseResult {
  const raw = (text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = raw.split("\n");
  const articles: BylawArticleDraft[] = [];
  const warnings: BylawParseWarning[] = [];
  let chapter: string | null = null;
  let current: BylawArticleDraft | null = null;

  function flush(): void {
    if (!current) return;
    current.body = current.body.trim();
    articles.push(current);
    current = null;
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current && current.body.length > 0) current.body += "\n";
      continue;
    }

    const ch = CHAPTER_RE.exec(line);
    if (ch) {
      flush();
      chapter = chapterHeading(Number(ch[1]), ch[2] ?? "");
      continue;
    }

    const art = ARTICLE_RE.exec(line);
    if (art) {
      flush();
      const n = Number(art[1]);
      const title = (art[2] ?? "").trim();
      const rest = (art[3] ?? "").trim();
      current = {
        chapter,
        ord: articles.length + 1,
        number: articleNumber(n),
        title,
        body: rest,
      };
      continue;
    }

    if (current) {
      current.body = current.body ? `${current.body}\n${line}` : line;
    }
  }
  flush();

  articles.forEach((a, i) => {
    a.ord = i + 1;
  });

  const seen = new Map<string, number>();
  let maxN = 0;
  for (const a of articles) {
    const n = Number(/(\d+)/.exec(a.number)?.[1] ?? 0);
    if (n > maxN) maxN = n;
    const prev = seen.get(a.number) ?? 0;
    seen.set(a.number, prev + 1);
    if (prev >= 1) warnings.push({ code: "duplicate_number", articleNumber: a.number });
    if (!a.title) warnings.push({ code: "missing_title", articleNumber: a.number });
    if (!a.body) warnings.push({ code: "empty_body", articleNumber: a.number });
  }
  for (let n = 1; n <= maxN; n += 1) {
    const num = articleNumber(n);
    if (!seen.has(num)) warnings.push({ code: "missing_number", articleNumber: num });
  }

  return { articles, warnings };
}
