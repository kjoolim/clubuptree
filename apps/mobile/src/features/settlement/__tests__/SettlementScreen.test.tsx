import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ThemeProvider } from "../../../ui/theme";
import { SettlementScreen } from "../screens/SettlementScreen";

const EVENT = "a1090000-0000-4000-8000-000000000010";
const ITEM = "a1090000-0000-4000-8000-000000000001";
const USER_A = "a1090000-0000-4000-8000-000000000002";
const USER_B = "a1090000-0000-4000-8000-000000000003";

const mockGet = jest.fn();
const mockUpsert = jest.fn();
const mockSave = jest.fn();
const mockConfirm = jest.fn();
const mockMembers = jest.fn();
const mockRemind = jest.fn();
const mockUnconfirm = jest.fn();
const mockClaimOutbox = jest.fn();
const mockConfirmPayOutbox = jest.fn();

jest.mock("expo-router", () => {
  const React = require("react");
  return {
    router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
    useLocalSearchParams: () => ({ id: EVENT, itemId: ITEM }),
  };
});

jest.mock("../../../lib/platform", () => ({
  useOnline: () => ({ isOnline: true }),
}));

jest.mock("../../sync/appOutbox", () => ({
  useAppOutbox: () => ({
    enqueue: jest.fn(),
    outbox: { remove: jest.fn() },
  }),
}));

jest.mock("../submitClaimPayment", () => ({
  submitClaimPaymentViaOutbox: (...a: unknown[]) => mockClaimOutbox(...a),
}));

jest.mock("../submitConfirmPayment", () => ({
  submitConfirmPaymentViaOutbox: (...a: unknown[]) => mockConfirmPayOutbox(...a),
}));

jest.mock("../components/ReceiptPanel", () => ({
  ReceiptPanel: () => null,
}));

jest.mock("../../../lib/platform/shareImage", () => ({
  canRenderCardImage: false,
  shareText: jest.fn(async () => "copied"),
  shareCardImage: jest.fn(async () => "shared"),
  saveCardImage: jest.fn(async () => "downloaded"),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string | number>) => {
      const map: Record<string, string> = {
        "settlement.title": "정산",
        "settlement.back": "뒤로",
        "settlement.config.payer": "누가 냈나요",
        "settlement.config.pickPayer": "누가 결제했나요? (이 사람이 돈을 받아요)",
        "settlement.config.searchPayer": "결제자 검색",
        "settlement.config.searchPayerClear": "검색어 지우기",
        "settlement.config.searchPayerPlaceholder": "이름으로 찾기",
        "settlement.payer.treasurer": "총무",
        "settlement.payer.self_pay": "각자 현장 결제",
        "settlement.payer.club_dues": "클럽 회비",
        "settlement.payer.member": "특정 회원",
        "settlement.payer.sponsor": "찬조",
        "settlement.config.selfPayOnly": "각자 현장 결제라 정산이 없어요",
        "settlement.config.subsidy": "지원",
        "settlement.subsidy.none": "지원 없음",
        "settlement.subsidy.dues_full": "회비 전액",
        "settlement.subsidy.dues_per_capita": "회비 1인당",
        "settlement.subsidy.sponsor": "찬조금",
        "settlement.config.split": "나머지 배분",
        "settlement.split.equal": "N분의 1",
        "settlement.split.tiered": "유형별 요금",
        "settlement.split.manual": "직접 금액",
        "settlement.config.total": "총액",
        "settlement.config.save": "설정 저장",
        "settlement.config.saved": "설정을 저장했어요",
        "settlement.amounts.title": "1인당 금액",
        "settlement.amounts.include": `${opts?.name} 포함`,
        "settlement.amounts.amountOf": `${opts?.name} 금액`,
        "settlement.amounts.lock": `${opts?.name} 금액 고정`,
        "settlement.amounts.unlock": `${opts?.name} 금액 고정 해제`,
        "settlement.amounts.lockAction": "고정",
        "settlement.amounts.unlockAction": "해제",
        "settlement.amounts.locked": "고정",
        "settlement.amounts.save": "금액 저장",
        "settlement.amounts.diffWarn": "차액이 있어요",
        "settlement.amounts.flatCashDiff": `차액 ${opts?.amount}원은 회비로`,
        "settlement.confirm.action": "정산 확정",
        "settlement.confirm.title": "정산을 확정할까요?",
        "settlement.confirm.ok": "확정",
        "settlement.confirm.cancel": "취소",
        "settlement.footer.hint": `총액 ${opts?.total} · 배분 ${opts?.sum} · 차액 ${opts?.diff}`,
        "settlement.remainder.title": "끝전 처리",
        "settlement.remainder.round.none": "반올림 없음",
        "settlement.remainder.round.100": "백 원",
        "settlement.remainder.round.1000": "천 원",
        "settlement.remainder.bearer.treasurer": "총무 부담",
        "settlement.remainder.bearer.club_dues": "회비 부담",
        "settlement.remainder.apply": "끝전 적용 후 저장",
        "settlement.member.myAmount": "내 금액",
        "settlement.member.amountValue": `${opts?.amount}원`,
        "settlement.member.collector": `수금자 ${opts?.name}`,
        "settlement.member.claim": "송금했어요",
        "settlement.member.reclaim": "다시 송금했어요",
        "settlement.member.claimed": "확인 대기",
        "settlement.member.confirmed": "입금이 확인됐어요",
        "settlement.member.deltaExtra": `추가로 ${opts?.amount}원 보내 주세요`,
        "settlement.member.deltaRefund": `${opts?.amount}원 환급이에요`,
        "settlement.member.claimDone": "송금했다고 알렸어요",
        "settlement.member.kakaoAccount": "카톡으로 계좌를 받아 주세요",
        "settlement.collect.title": "수금",
        "settlement.collect.filter.all": "전체",
        "settlement.collect.filter.none": "미송금",
        "settlement.collect.filter.claimed": "확인 대기",
        "settlement.collect.filter.confirmed": "확인됨",
        "settlement.collect.status.none": "미송금",
        "settlement.collect.status.claimed": "확인 대기",
        "settlement.collect.status.confirmed": "확인됨",
        "settlement.collect.confirm": `${opts?.name} 입금 확인`,
        "settlement.collect.confirmAction": "입금 확인",
        "settlement.collect.confirmDirect": `${opts?.name} 바로 확인`,
        "settlement.collect.confirmDirectAction": "바로 확인",
        "settlement.collect.confirmedNotice": "입금을 확인했어요",
        "settlement.collect.remind": "미입금자에게 알림",
        "settlement.collect.reminded": `${opts?.count}명에게 알렸어요`,
        "settlement.collect.remindLimited": "오늘은 이미 알림을 보냈어요",
        "settlement.collect.amountLine": `${opts?.amount}원`,
        "settlement.collect.kakaoAccount": "카톡으로 계좌를 알려 주세요",
        "settlement.collect.empty": "이 목록에 받을 금액이 없어요",
        "settlement.collect.unconfirm": `${opts?.name} 확인 취소`,
        "settlement.collect.unconfirmAction": "확인 취소",
        "settlement.collect.unconfirmTitle": "입금 확인 취소",
        "settlement.collect.unconfirmHint": `${opts?.name}님 입금 확인을 취소해요. 사유를 적어 주세요.`,
        "settlement.collect.unconfirmReasonPlaceholder": "취소 사유",
        "settlement.collect.unconfirmSubmit": "취소하기",
        "settlement.collect.unconfirmClose": "닫기",
        "settlement.collect.unconfirmedNotice": "입금 확인을 취소했어요",
        "roster.badgeNotJoined": "앱 미가입",
      };
      return map[key] ?? key;
    },
  }),
}));

let mockClubRole = "admin";
jest.mock("../../club/clubStore", () => ({
  useClubStore: (sel: (s: { clubs: unknown[]; activeClubId: string }) => unknown) =>
    sel({
      activeClubId: "c1090000-0000-4000-8000-000000000001",
      clubs: [{ id: "c1090000-0000-4000-8000-000000000001", role: mockClubRole }],
    }),
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: USER_A } }),
}));

const mockListTerms = jest.fn();
const mockGetTermSummary = jest.fn();

jest.mock("../../club/membersApi", () => ({
  listClubMembers: (...a: unknown[]) => mockMembers(...a),
}));

jest.mock("../../club/termsApi", () => ({
  listTerms: (...a: unknown[]) => mockListTerms(...a),
  getTermSummary: (...a: unknown[]) => mockGetTermSummary(...a),
}));

jest.mock("../api", () => ({
  getEventItemSettlement: (...a: unknown[]) => mockGet(...a),
  upsertEventItemSettlement: (...a: unknown[]) => mockUpsert(...a),
  saveSettlementLines: (...a: unknown[]) => mockSave(...a),
  confirmEventItemSettlement: (...a: unknown[]) => mockConfirm(...a),
  sendSettlementReminders: (...a: unknown[]) => mockRemind(...a),
  unconfirmSettlementPayment: (...a: unknown[]) => mockUnconfirm(...a),
}));

function detail(over: Record<string, unknown> = {}) {
  return {
    item_id: ITEM,
    settlement: {
      item_id: ITEM,
      payer_type: "treasurer",
      payer_user_id: USER_A,
      subsidy_type: "none",
      split_type: "equal",
      total_amount: 30000,
      remainder_round: "none",
      remainder_bearer: "treasurer",
      remainder_amount: 0,
      settlement_mode: "standard",
      status: "draft",
      currency: "KRW",
    },
    lines: [
      {
        user_id: USER_A,
        name: "김운영",
        is_placeholder: false,
        included: true,
        amount: 15000,
        amount_fixed: false,
        tier: "member",
        guest_count: 0,
      },
      {
        user_id: USER_B,
        name: "정현우",
        is_placeholder: false,
        included: true,
        amount: 15000,
        amount_fixed: false,
        tier: "member",
        guest_count: 0,
      },
    ],
    is_admin: true,
    is_collector: true,
    ...over,
  };
}

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <SettlementScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe("SettlementScreen (CLU-186 PR3)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClubRole = "admin";
    mockGet.mockResolvedValue(detail());
    mockUpsert.mockResolvedValue(undefined);
    mockSave.mockResolvedValue({ allocated_sum: 30000, difference: 0 });
    mockConfirm.mockResolvedValue(undefined);
    mockMembers.mockResolvedValue([
      { user_id: USER_A, role: "owner", level: 1, is_facilitator: false, name: "김운영" },
      { user_id: USER_B, role: "member", level: 1, is_facilitator: false, name: "정현우" },
    ]);
    mockListTerms.mockResolvedValue([
      { id: "t1090000-0000-4000-8000-000000000001", name: "2026", status: "active" },
    ]);
    mockGetTermSummary.mockResolvedValue({
      term: { id: "t1090000-0000-4000-8000-000000000001", name: "2026", status: "active" },
      officers: [
        { user_id: USER_A, name: "김운영", title: "회장", title_id: null, role: "owner" },
        { user_id: USER_B, name: "정현우", title: "총무", title_id: null, role: "admin" },
      ],
      matches: 0,
      events: 0,
      tournaments: 0,
      awards: [],
      sponsorship_total: 0,
    });
  });

  it("총무·특정 회원일 때 결제자 문구를 보여 준다", async () => {
    const ui = await renderScreen();
    expect(
      await ui.findByRole("header", {
        name: "누가 결제했나요? (이 사람이 돈을 받아요)",
      }),
    ).toBeTruthy();
  });

  it("결제자 칩은 앞 12명을 자르지 않고 검색한다 (CLU-210)", async () => {
    const extra = Array.from({ length: 13 }, (_, i) => ({
      user_id: `a1090000-0000-4000-8000-${String(i + 10).padStart(12, "0")}`,
      role: "member" as const,
      level: 1,
      is_facilitator: false,
      name: `결제후보${String.fromCharCode(65 + i)}`,
      is_placeholder: false,
    }));
    mockMembers.mockResolvedValue([
      { user_id: USER_A, role: "owner", level: 1, is_facilitator: false, name: "김운영" },
      { user_id: USER_B, role: "member", level: 1, is_facilitator: false, name: "정현우" },
      ...extra,
    ]);
    const ui = await renderScreen();
    expect(await ui.findByRole("button", { name: "결제후보M" })).toBeTruthy();
    await fireEvent.changeText(ui.getByLabelText("결제자 검색"), "결제후보M");
    expect(ui.getByRole("button", { name: "결제후보M" })).toBeTruthy();
    expect(ui.queryByRole("button", { name: "결제후보A" })).toBeNull();
  });

  it("저장된 결제자가 없으면 총무를 기본으로 고른다", async () => {
    mockGet.mockResolvedValue(
      detail({
        settlement: {
          ...detail().settlement,
          payer_user_id: null,
        },
      }),
    );
    const ui = await renderScreen();
    expect(await ui.findByRole("button", { name: "정현우" })).toBeTruthy();
    await waitFor(() => {
      expect(ui.getByRole("button", { name: "정현우" }).props.accessibilityState?.selected).toBe(
        true,
      );
    });
  });

  it("포함을 끄면 재배분되고 고정하면 잠긴다", async () => {
    const ui = await renderScreen();
    expect(await ui.findByText("정산")).toBeTruthy();
    expect(await ui.findByLabelText("정현우 포함")).toBeTruthy();

    fireEvent.press(ui.getByLabelText("정현우 포함"));
    await waitFor(() => {
      expect(ui.getByLabelText("김운영 금액").props.value).toBe("30,000");
    });

    fireEvent.changeText(ui.getByLabelText("김운영 금액"), "10000");
    await waitFor(() => {
      expect(ui.getByText("고정")).toBeTruthy();
      expect(ui.getByLabelText("김운영 금액").props.value).toBe("10,000");
    });
  });

  it("정액 현금형이면 차액 경고 대신 회비 안내하고 확정한다 (CLU-186 0113)", async () => {
    mockGet.mockResolvedValue(
      detail({
        settlement: {
          ...detail().settlement,
          split_type: "manual",
          total_amount: 30000,
          settlement_mode: "flat_cash",
        },
        lines: [
          {
            user_id: USER_A,
            name: "김운영",
            is_placeholder: false,
            included: true,
            amount: 20000,
            amount_fixed: true,
            tier: "member",
            guest_count: 0,
          },
          {
            user_id: USER_B,
            name: "정현우",
            is_placeholder: false,
            included: true,
            amount: 20000,
            amount_fixed: true,
            tier: "member",
            guest_count: 0,
          },
        ],
      }),
    );
    const ui = await renderScreen();
    expect(await ui.findByText("차액 10,000원은 회비로")).toBeTruthy();
    expect(ui.queryByText("차액이 있어요")).toBeNull();
    fireEvent.press(ui.getByText("정산 확정"));
    expect(await ui.findByText("정산을 확정할까요?")).toBeTruthy();
    fireEvent.press(ui.getByText("확정"));
    await waitFor(() => {
      expect(mockConfirm).toHaveBeenCalledWith(ITEM);
    });
  });

  it("각자 현장 결제면 정산 없음 안내만 보인다", async () => {
    mockGet.mockResolvedValue(
      detail({
        settlement: {
          ...detail().settlement,
          payer_type: "self_pay",
          total_amount: 0,
        },
        lines: [],
      }),
    );
    const ui = await renderScreen();
    expect(await ui.findByText("각자 현장 결제라 정산이 없어요")).toBeTruthy();
    expect(ui.queryByText("1인당 금액")).toBeNull();
  });

  it("확정 후 수금 목록에서 입금 확인한다", async () => {
    mockGet.mockResolvedValue(
      detail({
        settlement: { ...detail().settlement, status: "confirmed" },
        lines: [
          {
            user_id: USER_B,
            name: "정현우",
            is_placeholder: false,
            included: true,
            amount: 15000,
            amount_fixed: false,
            tier: "member",
            guest_count: 0,
            transfer_status: "claimed",
          },
        ],
      }),
    );
    mockConfirmPayOutbox.mockResolvedValue({ outcome: "sent" });
    const ui = await renderScreen();
    expect(await ui.findByText("수금")).toBeTruthy();
    fireEvent.press(ui.getByLabelText("정현우 입금 확인"));
    await waitFor(() => {
      expect(mockConfirmPayOutbox).toHaveBeenCalled();
      expect(ui.getByText("입금을 확인했어요")).toBeTruthy();
    });
  });

  it("확인됨 줄에서 확인 취소한다", async () => {
    mockGet.mockResolvedValue(
      detail({
        settlement: { ...detail().settlement, status: "confirmed" },
        lines: [
          {
            user_id: USER_B,
            name: "정현우",
            is_placeholder: false,
            included: true,
            amount: 15000,
            amount_fixed: false,
            tier: "member",
            guest_count: 0,
            transfer_status: "confirmed",
          },
        ],
      }),
    );
    mockUnconfirm.mockResolvedValue({ transfer_status: "claimed" });
    const ui = await renderScreen();
    expect(await ui.findByText("수금")).toBeTruthy();
    fireEvent.press(ui.getByLabelText("정현우 확인 취소"));
    expect(await ui.findByText("입금 확인 취소")).toBeTruthy();
    fireEvent.changeText(ui.getByLabelText("취소 사유"), "계좌 확인 필요");
    await waitFor(() => {
      expect(ui.getByLabelText("취소하기")).not.toBeDisabled();
    });
    fireEvent.press(ui.getByLabelText("취소하기"));
    await waitFor(() => {
      expect(mockUnconfirm).toHaveBeenCalledWith(ITEM, USER_B, "계좌 확인 필요");
      expect(ui.getByText("입금 확인을 취소했어요")).toBeTruthy();
    });
  });
});

describe("SettlementScreen 회원 송금 (CLU-186 PR4)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClubRole = "member";
    mockMembers.mockResolvedValue([]);
  });

  it("차액 배너와 다시 송금 버튼을 보여 준다", async () => {
    mockGet.mockResolvedValue(
      detail({
        is_admin: false,
        is_collector: false,
        settlement: { ...detail().settlement, status: "confirmed" },
        lines: [],
        my_line: {
          amount: 20000,
          transfer_status: "claimed",
          amount_at_claim: 15000,
          delta: 5000,
          collector_name: "김운영",
        },
      }),
    );
    mockClaimOutbox.mockResolvedValue({ outcome: "sent" });

    const ui = await renderScreen();
    expect(await ui.findByText("추가로 5,000원 보내 주세요")).toBeTruthy();
    fireEvent.press(ui.getByLabelText("다시 송금했어요"));
    await waitFor(() => {
      expect(mockClaimOutbox).toHaveBeenCalled();
    });
  });
});
