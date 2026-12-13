import type { BylawArticle } from "./api";

export function bylawShareUrl(
  webSiteUrl: string | null,
  appSiteUrl: string,
  clubId: string,
  articleNumber?: string | null,
): string {
  const web = webSiteUrl?.replace(/\/$/, "") ?? "";
  const app = appSiteUrl.replace(/\/$/, "");
  if (web) {
    const url = new URL(`/b/${encodeURIComponent(clubId)}`, `${web}/`);
    if (articleNumber) url.searchParams.set("a", articleNumber);
    return url.toString();
  }
  const url = new URL("/bylaws", `${app}/`);
  if (articleNumber) url.searchParams.set("article", articleNumber);
  return url.toString();
}

export function bylawShareText(input: {
  clubName: string;
  number: string;
  title: string;
  url: string;
}): string {
  return [`[${input.clubName}] ${input.number} ${input.title}`, input.url].join("\n");
}

export function filterArticles(articles: BylawArticle[], query: string): BylawArticle[] {
  const q = query.trim().toLowerCase();
  if (!q) return articles;
  return articles.filter((a) =>
    [a.number, a.title, a.body, a.chapter ?? ""].some((s) => s.toLowerCase().includes(q)),
  );
}

export function groupByChapter(articles: BylawArticle[]): { chapter: string | null; items: BylawArticle[] }[] {
  const groups: { chapter: string | null; items: BylawArticle[] }[] = [];
  for (const a of articles) {
    const last = groups[groups.length - 1];
    if (last && last.chapter === (a.chapter ?? null)) last.items.push(a);
    else groups.push({ chapter: a.chapter ?? null, items: [a] });
  }
  return groups;
}

export function bylawPdfHtml(input: {
  clubName: string;
  versionNo: number | null;
  articles: BylawArticle[];
}): string {
  const rows = input.articles
    .map(
      (a) =>
        `<section><h2>${escapeHtml(a.number)} ${escapeHtml(a.title)}</h2>${
          a.chapter ? `<p class="ch">${escapeHtml(a.chapter)}</p>` : ""
        }<p>${escapeHtml(a.body).replace(/\n/g, "<br/>")}</p></section>`,
    )
    .join("");
  const ver = input.versionNo != null ? `v${input.versionNo}` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(input.clubName)} ${ver}</title>
<style>body{font-family:sans-serif;color:#16211c;padding:24px;max-width:720px}h1{font-size:22px}h2{font-size:17px;margin:24px 0 8px}.ch{color:#5f675f;font-size:13px}</style>
</head><body><h1>${escapeHtml(input.clubName)} ${escapeHtml(ver)}</h1>${rows}</body></html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
