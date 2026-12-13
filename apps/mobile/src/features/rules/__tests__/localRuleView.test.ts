import {
  ackSummary,
  canSaveLocalRule,
  hasAckedSince,
  historyDiffs,
  snapshotFromUnknown,
} from "../localRuleView";

describe("localRuleView (T-062)", () => {
  it("제목·본문이 있어야 저장할 수 있다", () => {
    expect(
      canSaveLocalRule(
        { title: "컨시드(OK) 거리", body: "퍼터 한 클럽", scope: ["screen", "field"] },
        null,
      ),
    ).toBe(true);
    expect(canSaveLocalRule({ title: "", body: "퍼터 한 클럽", scope: ["all"] }, null)).toBe(false);
  });

  it("템플릿 값이 범위를 벗어나면 저장하지 않는다", () => {
    expect(
      canSaveLocalRule(
        {
          title: "멀리건",
          body: "티샷만",
          scope: ["all"],
          value: { value: 4 },
        },
        { type: "int", min: 0, max: 3 },
      ),
    ).toBe(false);
  });

  it("이력 두 버전을 칸 단위로 비교한다", () => {
    const { diffs } = historyDiffs(
      [
        {
          id: 2,
          rule_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          version: 2,
          snapshot: {
            title: "컨시드(OK) 거리",
            body: "그린에서 한 클럽",
            value: { value: 1 },
            scope: ["field"],
            related_article_id: null,
            is_active: true,
            template_id: null,
          },
          changed_by: "b2222222-2222-4222-8222-222222222222",
          changed_at: "2026-06-01T00:00:00.000Z",
          rule_title: "컨시드(OK) 거리",
          changer_name: "총무",
        },
        {
          id: 1,
          rule_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          version: 1,
          snapshot: {
            title: "컨시드(OK) 거리",
            body: "퍼터 한 클럽",
            value: { value: 1 },
            scope: ["screen", "field"],
            related_article_id: null,
            is_active: true,
            template_id: null,
          },
          changed_by: "b2222222-2222-4222-8222-222222222222",
          changed_at: "2026-05-01T00:00:00.000Z",
          rule_title: "컨시드(OK) 거리",
          changer_name: "총무",
        },
      ],
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    );
    expect(diffs.map((d) => d.field)).toEqual(["body", "scope"]);
  });

  it("확인률은 마지막 변경 이후 확인만 센다", () => {
    expect(
      ackSummary(
        [
          { acked_version_at: "2026-06-02T00:00:00.000Z" },
          { acked_version_at: "2026-05-01T00:00:00.000Z" },
        ],
        "2026-06-01T00:00:00.000Z",
        4,
      ),
    ).toEqual({ acked: 1, total: 4, pct: 25 });
  });

  it("스냅샷이 아니면 null이다", () => {
    expect(snapshotFromUnknown(null)).toBeNull();
    expect(snapshotFromUnknown("x")).toBeNull();
  });

  it("마지막 변경 이후에 확인했는지 본다", () => {
    expect(
      hasAckedSince(
        [{ user_id: "u1", acked_version_at: "2026-06-02T00:00:00.000Z" }],
        "u1",
        "2026-06-01T00:00:00.000Z",
      ),
    ).toBe(true);
    expect(
      hasAckedSince(
        [{ user_id: "u1", acked_version_at: "2026-05-01T00:00:00.000Z" }],
        "u1",
        "2026-06-01T00:00:00.000Z",
      ),
    ).toBe(false);
    expect(hasAckedSince([], null, "2026-06-01T00:00:00.000Z")).toBe(false);
  });
});
