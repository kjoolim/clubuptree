import { bylawPdfHtml, bylawShareUrl, filterArticles } from "../bylawView";

const articles = [
  { ord: 1, number: "제1조", title: "목적", body: "친목을 도모한다", chapter: "제1장 총칙" },
  { ord: 2, number: "제2조", title: "명칭", body: "굿샷", chapter: "제1장 총칙" },
];

describe("bylawView", () => {
  it("웹 사이트가 있으면 /b/{club}?a= 공유 URL을 만든다", () => {
    expect(bylawShareUrl("https://site.example", "https://app.example", "club-1", "제5조")).toBe(
      "https://site.example/b/club-1?a=%EC%A0%9C5%EC%A1%B0",
    );
  });

  it("웹 사이트가 없으면 앱 /bylaws 경로를 쓴다", () => {
    expect(bylawShareUrl(null, "https://app.example/", "club-1", "제5조")).toBe(
      "https://app.example/bylaws?article=%EC%A0%9C5%EC%A1%B0",
    );
  });

  it("검색어로 조를 걸러낸다", () => {
    expect(filterArticles(articles, "굿샷").map((a) => a.number)).toEqual(["제2조"]);
    expect(filterArticles(articles, "  ").length).toBe(2);
  });

  it("PDF HTML에 클럽 이름과 조 본문이 들어간다", () => {
    const html = bylawPdfHtml({ clubName: "굿샷", versionNo: 2, articles });
    expect(html).toContain("굿샷");
    expect(html).toContain("친목을 도모한다");
    expect(html).toContain("v2");
  });
});
