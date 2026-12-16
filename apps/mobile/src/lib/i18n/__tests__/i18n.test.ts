import { getLocale, i18n, setLocale, t } from "../index";

describe("i18n", () => {
  it("ko/en 공통 네임스페이스 키를 제공한다", async () => {
    await setLocale("ko");
    expect(t("tabs.home")).toBe("홈");
    expect(getLocale()).toBe("ko");

    await setLocale("en");
    expect(t("tabs.home")).toBe("Home");
    expect(i18n.exists("tabs.home")).toBe(true);
  });

  it("일정 상세 정원·회원별 참석 문구를 제공한다 (CLU-211)", async () => {
    await setLocale("ko");
    expect(t("events.detail.goingWithCapacity", { count: 8, capacity: 16 })).toBe(
      "참석 8명 · 정원 16명",
    );
    expect(t("events.detail.goingCount", { count: 8 })).toBe("참석 8명");
    expect(t("events.detail.rosterTitle", { total: 8 })).toBe("회원별 참석 (전체 8명)");
    expect(
      t("events.detail.rosterSummary", {
        going: 1,
        waitlist: 0,
        maybe: 1,
        notGoing: 1,
        none: 1,
        total: 8,
      }),
    ).toBe("참석 1 · 대기 0 · 미정 1 · 불참 1 · 미응답 1 · 클럽 활성 회원 8명");
    expect(t("events.editor.capacity")).toBe("정원(최대 참석 인원)");

    await setLocale("en");
    expect(t("events.detail.goingWithCapacity", { count: 8, capacity: 16 })).toBe(
      "8 going · 16 spots",
    );
    expect(t("events.detail.goingCount", { count: 8 })).toBe("8 going");
    expect(t("events.detail.rosterTitle", { total: 8 })).toBe("Member RSVPs (8 members)");
    expect(t("events.editor.capacity")).toBe("Capacity (max attendees)");
  });
});
