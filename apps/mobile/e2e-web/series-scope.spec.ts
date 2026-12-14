import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";
import { rsvpBarAnswerButton } from "./rsvpDetail";

// T-020d 완료 기준 (FR-A32, SCR-403a·439, 목업 EventScope, TC-DB-SER-05·08):
// 굿샷 월례회 매월 셋째 일요일 → 2월만 장소 변경 → 1월부터 이후 시간 변경 시 2월은 그대로 → 8월 취소.
// 내년 1~12월로 만들어 다른 E2E의 "다음 일정"을 건드리지 않는다.

const TITLE = "E2E 굿샷 월례회";
const YEAR = new Date().getFullYear() + 1;

type Row = { id: string; series_index: number; starts_at: string; place_name: string | null };

function kst(at: string) {
  return new Date(at).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function golfClubId() {
  const clubs = (await demoRest("rpc/list_my_clubs", {})) as { id: string; name: string }[];
  const club = clubs.find((c) => c.name === "위시티 자이 굿샷");
  if (!club) throw new Error("demo golf club missing");
  return club.id;
}

async function seriesRows(seriesId: string) {
  return (await demoRest(
    `events?select=id,series_index,starts_at,place_name&series_id=eq.${seriesId}&order=series_index`,
  )) as Row[];
}

test.describe("반복 일정 수정·취소 범위 (T-020d)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("2월만 장소 변경 → 이후 시간 변경에도 2월은 그대로 → 8월만 취소", async ({ page }) => {
    const clubId = await golfClubId();
    const places = (await demoRest(
      `club_places?select=id,name&club_id=eq.${clubId}&archived_at=is.null`,
    )) as { id: string; name: string }[];
    const lake = places.find((p) => p.name === "레이크우드CC");
    if (!lake) throw new Error("demo place missing");
    const created = (await demoRest("rpc/create_series", {
      p_series: {
        club_id: clubId,
        rrule: "FREQ=MONTHLY;BYDAY=3SU",
        dtstart_local: `${YEAR}-01-01T07:30:00`,
        until_date: `${YEAR}-12-31`,
        max_count: null,
        template: { title: TITLE, kind: "regular", duration_min: 180, place_id: lake.id },
      },
    })) as { series_id: string; event_ids: string[] };
    expect(created.event_ids).toHaveLength(12);
    const rows = await seriesRows(created.series_id);
    const [jan, feb, , , , , , aug] = rows;
    if (!jan || !feb || !aug) throw new Error("series rows missing");

    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");

    // 2월만 솔빛CC (이 일정만)
    await navigateInApp(page, `/event/${feb.id}/edit`);
    await expect(page.getByLabel("제목")).toHaveValue(TITLE);
    await page.getByRole("button", { name: "솔빛CC" }).click();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByRole("heading", { name: "반복 일정을 수정해요" })).toBeVisible();
    await expect(page.getByText("바뀐 것: 장소 레이크우드CC → 솔빛CC")).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /^이 일정만, 2월 \d+일만 바꿔요$/ }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      page.getByRole("radio", { name: /^이 일정과 이후 일정, 2월 \d+일부터 11개$/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("radio", { name: "앞으로의 모든 일정, 지난 일정과 기록은 바뀌지 않아요" }),
    ).toBeVisible();
    await page.waitForTimeout(600);
    await captureWithMockup(page, {
      name: "SCR-403a",
      title: "SCR-403a 반복 일정 수정 범위",
      mockup: "EventScope",
    });
    await page.getByRole("button", { name: "저장", exact: true }).last().click();
    await page.waitForURL(`**/event/${feb.id}`);
    await expect(page.getByText("솔빛CC").first()).toBeVisible();

    // 1월부터 이후 일정 시간 08:00 → 따로 고친 2월은 그대로
    await navigateInApp(page, `/event/${jan.id}/edit`);
    await expect(page.getByLabel("시작 시간")).toHaveValue("07:30");
    await page.getByLabel("시작 시간").fill("08:00");
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByText("바뀐 것: 시간 07:30 → 08:00")).toBeVisible();
    await page
      .getByRole("radio", {
        name: /^이 일정과 이후 일정, 1월 \d+일부터 11개\. 따로 고친 일정 1개는 그대로 둬요$/,
      })
      .click();
    await page.getByRole("button", { name: "저장", exact: true }).last().click();
    await page.waitForURL(`**/event/${jan.id}`);

    const after = await seriesRows(created.series_id);
    expect(after.map((r) => kst(r.starts_at))).toEqual([
      "08:00",
      "07:30",
      ...Array(10).fill("08:00"),
    ]);
    expect(after[1]?.place_name).toBe("솔빛CC");
    expect(after[2]?.place_name).toBe("레이크우드CC");

    // 8월만 취소 (사유)
    await navigateInApp(page, `/event/${aug.id}`);
    await page.getByRole("button", { name: "일정 취소" }).click();
    await expect(page.getByRole("heading", { name: "반복 일정을 취소해요" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^이 일정만 취소, / })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByLabel("취소 사유 (선택)").fill("여름 휴가");
    await page.getByRole("button", { name: "일정 취소" }).last().click();
    await expect(page.getByText("일정을 취소했어요")).toBeVisible();
    await expect(page.getByText("취소된 일정이에요 · 여름 휴가")).toBeVisible();
    // 취소된 일정: 응답 바는 펼침 유지·버튼 비활성 (칩 아님). 바 region만
    await expect(rsvpBarAnswerButton(page, "참석")).toBeDisabled();

    // 반복 일정 목록: 취소한 8월은 남은 횟수에서 빠진다
    await navigateInApp(page, "/club/series");
    await expect(page.getByLabel(new RegExp(`^${TITLE}, `))).toContainText("남은 11회");
  });
});
