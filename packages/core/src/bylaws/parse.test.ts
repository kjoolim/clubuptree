import { describe, expect, it } from "vitest";

import { compareBylawArticles } from "./compare.js";
import { parseBylawText } from "./parse.js";
import { STANDARD_BYLAW_TEMPLATE_TEXT, standardBylawTemplate } from "./template.js";

describe("TC-CORE-BY 회칙 파서 (08 §3.6)", () => {
  it('TC-CORE-BY-01: "제1장 총칙"과 제1·2조 제목을 뽑는다', () => {
    const text = "제1장 총칙\n제1조(목적) 이 회는 친목을 도모한다.\n제2조(명칭) 이 회의 이름은 굿샷이다.";
    const r = parseBylawText(text);
    expect(r.articles).toHaveLength(2);
    expect(r.articles[0]?.chapter).toBe("제1장 총칙");
    expect(r.articles.map((a) => a.number)).toEqual(["제1조", "제2조"]);
    expect(r.articles[0]?.title).toBe("목적");
    expect(r.articles[1]?.title).toBe("명칭");
    expect(r.articles[0]?.body).toContain("친목");
    expect(r.warnings).toEqual([]);
  });

  it('TC-CORE-BY-02: "제 3 조 (회비)" 띄어쓰기 변형을 인식한다', () => {
    const r = parseBylawText("제 3 조 (회비) 월 1만 원");
    expect(r.articles).toHaveLength(1);
    expect(r.articles[0]?.number).toBe("제3조");
    expect(r.articles[0]?.title).toBe("회비");
    expect(r.articles[0]?.body).toBe("월 1만 원");
  });

  it("TC-CORE-BY-03: 조 번호가 빠지거나 중복이면 경고를 돌린다", () => {
    const r = parseBylawText(
      "제1조(하나) 본문\n제1조(또하나) 중복\n제3조(셋) 본문",
    );
    expect(r.articles).toHaveLength(3);
    expect(r.warnings.some((w) => w.code === "duplicate_number" && w.articleNumber === "제1조")).toBe(
      true,
    );
    expect(r.warnings.some((w) => w.code === "missing_number" && w.articleNumber === "제2조")).toBe(
      true,
    );
  });

  it("본문 없는 조·제목 없는 조는 경고한다", () => {
    const r = parseBylawText("제1조\n제2조(이름) ");
    expect(r.warnings.some((w) => w.code === "missing_title" && w.articleNumber === "제1조")).toBe(
      true,
    );
    expect(r.warnings.some((w) => w.code === "empty_body")).toBe(true);
  });

  it("조 다음 줄은 본문에 이어 붙인다", () => {
    const r = parseBylawText("제1조(목적)\n첫 줄\n둘째 줄");
    expect(r.articles[0]?.body).toBe("첫 줄\n둘째 줄");
  });

  it("표준 템플릿은 장 7·조 19로 나뉜다", () => {
    const articles = standardBylawTemplate();
    const chapters = new Set(articles.map((a) => a.chapter));
    expect(chapters.size).toBe(7);
    expect(articles).toHaveLength(19);
    expect(parseBylawText(STANDARD_BYLAW_TEMPLATE_TEXT).warnings).toEqual([]);
  });
});

describe("TC-CORE-BY-04 조 단위 비교", () => {
  it("추가·삭제·변경 조를 가른다", () => {
    const v1 = [
      { number: "제1조", title: "목적", body: "친목", chapter: "제1장 총칙" },
      { number: "제2조", title: "명칭", body: "굿샷", chapter: "제1장 총칙" },
      { number: "제3조", title: "회비", body: "월 1만", chapter: "제2장 회원" },
    ];
    const v2 = [
      { number: "제1조", title: "목적", body: "친목과 건강", chapter: "제1장 총칙" },
      { number: "제2조", title: "명칭", body: "굿샷", chapter: "제1장 총칙" },
      { number: "제4조", title: "임원", body: "회장", chapter: "제3장 임원" },
    ];
    const diff = compareBylawArticles(v1, v2);
    expect(diff.find((d) => d.number === "제1조")?.kind).toBe("changed");
    expect(diff.find((d) => d.number === "제2조")?.kind).toBe("unchanged");
    expect(diff.find((d) => d.number === "제3조")?.kind).toBe("removed");
    expect(diff.find((d) => d.number === "제4조")?.kind).toBe("added");
  });
});
