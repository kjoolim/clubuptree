import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { captureWithMockup, compareDir } from "./compose";
import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// T-020e 완료 기준 (FR-A33, SCR-439a, 목업 YearPlan, TC-DB-SER-13·14):
// 굿샷 1년 일정 만들기 → 2월 장소·티오프, 7·8월 쉬는 달을 한 번에 저장 → 공유 카드 → 다음 해 이어 만들기.
// 내년 1~12월로 만들어 다른 E2E의 "다음 일정"을 건드리지 않는다.

const TITLE = "E2E 연간 월례회";
const YEAR = new Date().getFullYear() + 1;

type Row = {
  series_index: number;
  place_name: string | null;
  tee_time: string | null;
  cancelled_at: string | null;
};

async function golfClubId() {
  const clubs = (await demoRest("rpc/list_my_clubs", {})) as { id: string; name: string }[];
  const club = clubs.find((c) => c.name === "위시티 자이 굿샷");
  if (!club) throw new Error("demo golf club missing");
  return club.id;
}

function kst(at: string | null) {
  if (!at) return null;
  return new Date(at).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
  });
}

test.describe("연간 일정표 (T-020e)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("2월 장소·7·8월 쉬는 달을 한 번에 저장하고, 공유한 뒤 다음 해를 이어 만든다", async ({
    page,
  }) => {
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
        template: {
          title: TITLE,
          kind: "tournament",
          duration_min: 300,
          place_id: lake.id,
          tee_offset_min: 0,
        },
      },
    })) as { series_id: string; event_ids: string[] };
    expect(created.event_ids).toHaveLength(12);

    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");

    // 클럽 일정 → 연간 일정 → 반복 일정 줄
    await navigateInApp(page, "/events");
    await page.getByRole("button", { name: "연간 일정" }).click();
    await page.getByLabel(new RegExp(`^${TITLE}, `)).click();
    await page.waitForURL(`**/club/series/${created.series_id}`);
    await expect(page.getByText(`${YEAR} ${TITLE} 연간 일정`)).toBeVisible();
    await expect(
      page.getByText("매월 셋째 일요일 · 기본 레이크우드CC · 12회 · 줄을 눌러 고쳐요"),
    ).toBeVisible();

    // 2월: 솔빛CC · 티오프 08:10
    await page.getByRole("button", { name: /^2월 \d+일 \(일\), 레이크우드CC, 07:30$/ }).click();
    await page.getByRole("button", { name: "솔빛CC" }).click();
    await page.getByLabel("티오프").fill("08:10");
    await page.getByRole("button", { name: "적용" }).click();
    await expect(
      page.getByRole("button", { name: /^2월 \d+일 \(일\), 솔빛CC, 08:10, 변경$/ }),
    ).toBeVisible();

    // 7·8월 쉬는 달 (접힌 4~12월을 펼쳐서)
    await page.getByRole("button", { name: "4~12월 9회 · 레이크우드CC" }).click();
    for (const m of [7, 8]) {
      await page
        .getByRole("button", { name: new RegExp(`^${m}월 \\d+일 \\(일\\), 레이크우드CC, 07:30$`) })
        .click();
      await page.getByRole("button", { name: "쉬는 달로 바꾸기" }).click();
      await expect(
        page.getByRole("button", {
          name: new RegExp(`^${m}월 \\d+일 \\(일\\), 쉬는 달, 취소, 변경$`),
        }),
      ).toBeVisible();
    }
    await expect(
      page.getByText("고친 회차 3개 · 저장하면 참석 응답자에게 한 번 알려요"),
    ).toBeVisible();
    await page.waitForTimeout(300);
    await captureWithMockup(page, {
      name: "SCR-439a",
      title: "SCR-439a 연간 일정표",
      mockup: "YearPlan",
    });

    await page.getByRole("button", { name: "변경 3건 저장" }).click();
    await expect(page.getByText("회차 3개를 저장했어요.")).toBeVisible();
    const rows = (await demoRest(
      `events?select=series_index,place_name,tee_time,cancelled_at&series_id=eq.${created.series_id}&order=series_index`,
    )) as Row[];
    expect(
      rows.map((r) => (r.cancelled_at ? "쉬는 달" : `${r.place_name} ${kst(r.tee_time)}`)),
    ).toEqual([
      "레이크우드CC 07:30",
      "솔빛CC 08:10",
      ...Array(4).fill("레이크우드CC 07:30"),
      "쉬는 달",
      "쉬는 달",
      ...Array(4).fill("레이크우드CC 07:30"),
    ]);

    // 공유 카드
    await page.getByRole("button", { name: "공유", exact: true }).click();
    await expect(page.getByText("연간 일정 공유")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "이미지 저장", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`연간일정-${YEAR}.png`);
    await download.saveAs(join(compareDir, "SCR-439a-card.png"));
    await expect(page.getByText("이미지를 저장했어요. 단톡방에 올려 주세요")).toBeVisible();
    await page.getByRole("button", { name: "닫기" }).last().click();

    // 다음 해 이어 만들기 (바꾼 장소 가져오기)
    await page.getByRole("button", { name: `${YEAR + 1}년 일정 이어 만들기` }).click();
    await expect(
      page.getByRole("radio", { name: "올해 바꾼 장소를 같은 달에 쓰기, 2월 솔빛CC" }),
    ).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: `${YEAR + 1}년 일정 만들기` }).click();
    await expect(page.getByText(`${YEAR + 1} ${TITLE} 연간 일정`)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^2월 \d+일 \(일\), 솔빛CC, 07:30$/ }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "4~12월 9회 · 레이크우드CC" })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole("button", { name: `${YEAR + 1}년 일정 보기` })).toBeVisible();
  });
});
