import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { EventRsvpRoster } from "../components/EventRsvpRoster";
import { countRsvpRoster, rsvpRosterTotal } from "../eventRsvpRosterView";

const members = [
  {
    user_id: "b2222222-2222-4222-8222-222222222222",
    name: "김민수",
    is_placeholder: false,
    status: "waitlist" as const,
    waitlist_pos: 2,
    set_by_admin: true,
  },
  {
    user_id: "e5555555-5555-4555-8555-555555555555",
    name: "명부회원",
    is_placeholder: true,
    status: null,
    waitlist_pos: null,
    set_by_admin: false,
  },
  {
    user_id: "c3333333-3333-4333-8333-333333333333",
    name: "이성민",
    is_placeholder: false,
    status: "going" as const,
    waitlist_pos: null,
    set_by_admin: false,
  },
  {
    user_id: "d4444444-4444-4444-8444-444444444444",
    name: "정훈",
    is_placeholder: false,
    status: "maybe" as const,
    waitlist_pos: null,
    set_by_admin: false,
  },
  {
    user_id: "f6666666-6666-4666-8666-666666666666",
    name: "도윤",
    is_placeholder: false,
    status: "not_going" as const,
    waitlist_pos: null,
    set_by_admin: false,
  },
];

async function renderRoster(onChange = jest.fn()) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <EventRsvpRoster members={members} onChange={onChange} />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  return onChange;
}

describe("EventRsvpRoster (CLU-162 · CLU-210)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  it("상태별 섹션 합이 전체와 같고 명부 배지·대리 응답이 된다", async () => {
    const onChange = await renderRoster();

    expect(screen.getByLabelText("회원별 참석 (전체 5명)")).toBeTruthy();
    expect(screen.getByRole("header", { name: "회원별 참석 (전체 5명)" })).toBeTruthy();
    expect(screen.queryByRole("header", { name: "참석 현황" })).toBeNull();
    const counts = countRsvpRoster(members);
    expect(rsvpRosterTotal(counts)).toBe(members.length);
    expect(
      screen.getByText("참석 1 · 대기 1 · 미정 1 · 불참 1 · 미응답 1 · 클럽 활성 회원 5명"),
    ).toBeTruthy();
    expect(screen.getByRole("header", { name: "참석 1" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "대기 1" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "미정 1" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "불참 1" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "미응답 1" })).toBeTruthy();
    expect(screen.getByText("운영자 입력")).toBeTruthy();
    expect(screen.getByText("대기 2번째")).toBeTruthy();
    expect(screen.getByText("앱 미가입")).toBeTruthy();
    expect(screen.getByLabelText("명부회원, 앱 미가입 참석·불참·미정")).toBeTruthy();

    await fireEvent.press(
      within(screen.getByRole("tablist", { name: "명부회원, 앱 미가입 참석·불참·미정" })).getByRole(
        "tab",
        { name: "불참" },
      ),
    );
    expect(onChange).toHaveBeenCalledWith("e5555555-5555-4555-8555-555555555555", "not_going");
  });

  it("검색·필터 칩으로 명단을 좁힌다", async () => {
    await renderRoster();
    await fireEvent.press(screen.getByRole("button", { name: "미응답" }));
    expect(screen.getByText("명부회원")).toBeTruthy();
    expect(screen.queryByText("이성민")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "전체" }));
    await fireEvent.changeText(screen.getByLabelText("회원 검색"), "이성");
    expect(screen.getByText("이성민")).toBeTruthy();
    expect(screen.queryByText("명부회원")).toBeNull();
  });
});
