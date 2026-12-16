import { expect, type Locator, type Page } from "@playwright/test";

/**
 * CLU-163 SCR-102: 일정 상세는 본문 「참석 여부」카드와 하단 응답 바(또는 칩)가 같이 있다.
 * getByText('…응답했어요') / getByLabel('참석 여부') 부분일치는 strict 충돌 → 표면별 헬퍼.
 * #181 명부 행 a11y는「{{name}} 참석 여부」·세그먼트「참석」과 겹칠 수 있어
 * 상세의 응답 버튼은 반드시 `rsvpBarRegion` 안으로 한정한다.
 */

export type RsvpAnswerLabel = "참석" | "불참" | "미정";

type Root = Page | Locator;

const cardPhrase: Record<RsvpAnswerLabel, string> = {
  참석: "참석으로 응답했어요",
  불참: "불참으로 응답했어요",
  미정: "미정으로 응답했어요",
};

export function rsvpCard(page: Page) {
  return page.getByLabel("참석 여부", { exact: true });
}

export function rsvpBarRegion(page: Page) {
  return page.getByRole("region", { name: "참석 응답" });
}

export function rsvpChip(page: Page, answer: RsvpAnswerLabel) {
  return page.getByRole("button", { name: new RegExp(`내 응답 ${answer}`) });
}

/** 홈 NextEventCard 등 region이 없을 때. 상세에서는 `rsvpBarAnswerButton` 사용 */
export function rsvpAnswerButton(root: Root, answer: RsvpAnswerLabel) {
  return root.getByRole("button", { name: answer, exact: true });
}

/** 일정 상세 하단 바 안의 참석/불참/미정 (#181 명부와 분리) */
export function rsvpBarAnswerButton(page: Page, answer: RsvpAnswerLabel) {
  return rsvpAnswerButton(rsvpBarRegion(page), answer);
}

/** 접힌 칩을 getByRole로 펼친 뒤 응답 영역이 보이게 한다 */
export async function expandRsvpChip(page: Page, answer: RsvpAnswerLabel) {
  await expect(rsvpChip(page, answer)).toBeVisible();
  await rsvpChip(page, answer).click();
  await expect(rsvpBarRegion(page)).toBeVisible();
}

/**
 * 방금 상세에서 응답한 직후(바 펼침 유지): 본문 카드 + 바 XP를 각각 검증.
 */
export async function expectRsvpCardAndBarXp(page: Page, answer: RsvpAnswerLabel) {
  const phrase = cardPhrase[answer];
  await expect(rsvpCard(page)).toContainText(phrase);
  await expect(rsvpBarRegion(page).getByLabel(`${phrase} · +5 XP`)).toBeVisible();
}

/**
 * 이미 응답한 채 상세 진입(칩 기본): 카드·칩 확인 → 펼친 뒤 region XP.
 */
export async function expectRsvpCardChipThenXp(page: Page, answer: RsvpAnswerLabel) {
  const phrase = cardPhrase[answer];
  await expect(rsvpCard(page)).toContainText(phrase);
  await expandRsvpChip(page, answer);
  await expect(rsvpBarRegion(page).getByLabel(`${phrase} · +5 XP`)).toBeVisible();
}

/**
 * SCR-508: 첫 참석 응답 직후 홈 화면·알림 안내. [다음에]로 닫는다 (FR-A17, FLOW-16).
 * 시트가 없으면 그대로 둔다. install-prompt E2E는 시트를 남겨 둔다.
 */
export async function dismissInstallPromptIfShown(page: Page, timeout = 10_000) {
  const later = page.getByRole("button", { name: "다음에", exact: true });
  try {
    await later.waitFor({ state: "visible", timeout });
  } catch {
    return;
  }
  await later.click();
  await expect(later).toHaveCount(0);
}

/**
 * 칩이면 펼친 뒤 바 안의 참석/불참/미정 버튼을 누른다.
 * @param expandFrom 시드가 이미 응답한 값(미정이면 '미정'). 미응답이면 생략.
 * @param keepInstallPrompt true면 SCR-508 시트를 닫지 않는다.
 */
export async function clickRsvpAnswer(
  page: Page,
  answer: RsvpAnswerLabel,
  expandFrom?: RsvpAnswerLabel,
  options?: { keepInstallPrompt?: boolean },
) {
  if (expandFrom) await expandRsvpChip(page, expandFrom);
  const btn = rsvpBarAnswerButton(page, answer);
  await expect(btn).toBeVisible();
  await btn.click();
  if (!options?.keepInstallPrompt) await dismissInstallPromptIfShown(page);
}

/**
 * 홈 NextEventCard: 이미 응답이면 칩 → 펼친 뒤 참석/불참/미정 (CLU-172).
 * 미응답이면 버튼이 이미 보인다. 카드 로드 전에 count===0으로 빠져나가지 않는다.
 */
export async function expandHomeRsvpChip(page: Page, answer: RsvpAnswerLabel) {
  const chip = rsvpChip(page, answer);
  const answerBtn = rsvpAnswerButton(page, answer);
  // 칩 또는 응답 버튼 중 하나가 보일 때까지 기다린 뒤, 칩이면 펼친다
  await expect(chip.or(answerBtn).first()).toBeVisible({ timeout: 15_000 });
  if ((await chip.count()) === 0) return;
  await chip.click();
  await expect(answerBtn).toBeVisible();
}

/** 홈 카드에서 칩이면 펼친 뒤 exact 참석/불참/미정을 누른다 */
export async function clickHomeRsvpAnswer(
  page: Page,
  answer: RsvpAnswerLabel,
  expandFrom?: RsvpAnswerLabel,
) {
  if (expandFrom) await expandHomeRsvpChip(page, expandFrom);
  const btn = rsvpAnswerButton(page, answer);
  await expect(btn).toBeVisible();
  await btn.click();
}
