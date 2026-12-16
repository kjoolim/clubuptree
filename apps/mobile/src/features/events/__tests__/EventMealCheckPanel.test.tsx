import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { EventMealCheckPanel } from "../components/EventMealCheckPanel";

const LUNCH = {
  id: "a1090000-0000-4000-8000-000000000001",
  kind: "lunch" as const,
  title: "점심",
};

describe("EventMealCheckPanel (CLU-210)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  it("참석 전원 줄과 미응답 참석 처리 버튼을 보여 준다", async () => {
    const onToggle = jest.fn();
    const onCheck = jest.fn();
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <EventMealCheckPanel
            items={[LUNCH]}
            rosters={{
              [LUNCH.id]: [
                {
                  user_id: "a0000000-0000-4000-8000-000000000001",
                  name: "김운영",
                  is_placeholder: false,
                  attending: true,
                  guest_count: 0,
                  guest_names: [],
                },
                {
                  user_id: "a0000000-0000-4000-8000-000000000015",
                  name: "권명부",
                  is_placeholder: true,
                  attending: true,
                  guest_count: 0,
                  guest_names: [],
                },
              ],
            }}
            members={[
              {
                user_id: "a0000000-0000-4000-8000-000000000001",
                name: "김운영",
                is_placeholder: false,
                status: "going",
                waitlist_pos: null,
                set_by_admin: false,
              },
              {
                user_id: "a0000000-0000-4000-8000-000000000015",
                name: "권명부",
                is_placeholder: true,
                status: "going",
                waitlist_pos: null,
                set_by_admin: false,
              },
              {
                user_id: "a0000000-0000-4000-8000-000000000012",
                name: "오영수",
                is_placeholder: false,
                status: null,
                waitlist_pos: null,
                set_by_admin: false,
              },
            ]}
            onToggleGoing={onToggle}
            onCheckUnanswered={onCheck}
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByRole("header", { name: "식사 참석" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "김운영 · 점심 참석" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "권명부, 앱 미가입 · 점심 참석" })).toBeTruthy();
    expect(screen.getByText("앱 미가입")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "오영수 · 점심 참석 처리하고 체크" }));
    expect(onCheck).toHaveBeenCalled();
  });
});
