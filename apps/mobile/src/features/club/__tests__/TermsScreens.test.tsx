import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import { TermEditScreen } from "../screens/TermEditScreen";
import { TermsScreen } from "../screens/TermsScreen";
import { TitlesScreen } from "../screens/TitlesScreen";
import type { ClubTerm, ClubTitle, TermSummary } from "../termsApi";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const NOW_TERM = "a1111111-1111-4111-8111-111111111111";
const PAST_TERM = "a2222222-2222-4222-8222-222222222222";
const T_OWNER = "b1111111-1111-4111-8111-111111111111";
const T_TREASURER = "b2222222-2222-4222-8222-222222222222";
const T_ADVISER = "b3333333-3333-4333-8333-333333333333";
const T_OLD = "b4444444-4444-4444-8444-444444444444";
const U_KIM = "d1111111-1111-4111-8111-111111111111";
const U_PARK = "d2222222-2222-4222-8222-222222222222";
const U_LEE = "d3333333-3333-4333-8333-333333333333";

const mockTerms = jest.fn();
const mockTitles = jest.fn();
const mockSummary = jest.fn();
const mockUpsertTitle = jest.fn();
const mockReorder = jest.fn();
const mockArchive = jest.fn();
const mockCreateTerm = jest.fn();
const mockUpdateTerm = jest.fn();
const mockSetOfficers = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { id?: string } = {};

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
    canGoBack: () => true,
    replace: jest.fn(),
  },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual<typeof import("react")>("react");
    useEffect(cb, [cb]);
  },
}));

jest.mock("../termsApi", () => ({
  ...jest.requireActual("../termsApi"),
  listTerms: (...a: unknown[]) => mockTerms(...a),
  listTitles: (...a: unknown[]) => mockTitles(...a),
  getTermSummary: (...a: unknown[]) => mockSummary(...a),
  upsertTitle: (...a: unknown[]) => mockUpsertTitle(...a),
  reorderTitles: (...a: unknown[]) => mockReorder(...a),
  archiveTitle: (...a: unknown[]) => mockArchive(...a),
  createTerm: (...a: unknown[]) => mockCreateTerm(...a),
  updateTerm: (...a: unknown[]) => mockUpdateTerm(...a),
  setTermOfficers: (...a: unknown[]) => mockSetOfficers(...a),
}));

jest.mock("../membersApi", () => ({
  listClubMembers: () =>
    Promise.resolve([
      { user_id: U_KIM, role: "owner", level: 1, is_facilitator: false, name: "김운영" },
      { user_id: U_PARK, role: "admin", level: 1, is_facilitator: false, name: "박총무" },
      { user_id: U_LEE, role: "member", level: 1, is_facilitator: false, name: "이경기" },
    ]),
}));

const TERMS: ClubTerm[] = [
  { id: NOW_TERM, name: "2026년 운영진", starts_on: "2026-01-01", ends_on: null, status: "active" },
  {
    id: PAST_TERM,
    name: "2025년 운영진",
    starts_on: "2025-01-01",
    ends_on: "2025-12-31",
    status: "closed",
  },
];

function title(id: string, name: string, over: Partial<ClubTitle> = {}): ClubTitle {
  return { id, name, role: "admin", is_owner: false, sort_order: 0, archived_at: null, ...over };
}
const TITLES = [
  title(T_OWNER, "회장", { role: "owner", is_owner: true }),
  title(T_TREASURER, "총무", { sort_order: 1 }),
  title(T_ADVISER, "고문", { role: "member", sort_order: 2 }),
  title(T_OLD, "홍보이사", { sort_order: 3, archived_at: "2026-02-01T00:00:00Z" }),
];

function summary(term: ClubTerm, over: Partial<TermSummary> = {}): TermSummary {
  return {
    term,
    officers: [
      { user_id: U_KIM, name: "김운영", title: "회장", title_id: T_OWNER, role: "owner" },
      { user_id: U_PARK, name: "박총무", title: "총무", title_id: T_TREASURER, role: "admin" },
    ],
    matches: 12,
    events: 30,
    tournaments: 11,
    awards: [],
    sponsorship_total: 200000,
    ...over,
  };
}

function setClub(role: "owner" | "member") {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: "굿샷", sport: "golf", role, level: 1 }],
  });
}

async function renderScreen(ui: ReactElement) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

beforeAll(async () => {
  await setLocale("ko");
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockTerms.mockResolvedValue(TERMS);
  mockTitles.mockResolvedValue(TITLES);
  mockSummary.mockImplementation((_club: string, termId: string) =>
    Promise.resolve(
      termId === PAST_TERM
        ? summary(TERMS[1]!, {
            officers: [
              { user_id: U_LEE, name: "이경기", title: "경기이사", title_id: null, role: "admin" },
            ],
          })
        : summary(TERMS[0]!, { dues_total: 360000 }),
    ),
  );
});

describe("SCR-433 TermsScreen (T-120)", () => {
  it("지금 임기의 운영진과 기록을 보여주고 지난 임기를 고르면 그때 직책 이름 그대로 보인다", async () => {
    setClub("owner");
    await renderScreen(<TermsScreen />);

    expect(await screen.findByRole("button", { name: "회장, 김운영" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2026년 운영진, 지금 임기" })).toHaveProp(
      "aria-pressed",
      true,
    );
    expect(screen.getByText("지금 · 2026.1.1 ~")).toBeTruthy();
    expect(screen.getByRole("button", { name: "경기, 12경기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "찬조 합계, 200,000원" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "회비 합계, 운영진만 보여요, 360,000원" }),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "2025년 운영진, 지난 임기" }));
    expect(await screen.findByRole("button", { name: "경기이사, 이경기" })).toBeTruthy();
    expect(screen.getByText("지난 · 2025.1.1 ~ 2025.12.31")).toBeTruthy();
    expect(mockSummary).toHaveBeenLastCalledWith(CLUB, PAST_TERM);
    expect(screen.queryByRole("button", { name: "임기·운영진 고치기" })).toBeNull();
  });

  it("운영진은 고치기·새 임기·직책 관리로 간다", async () => {
    setClub("owner");
    await renderScreen(<TermsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "임기·운영진 고치기" }));
    await fireEvent.press(screen.getByRole("button", { name: "새 임기 만들기" }));
    await fireEvent.press(screen.getByRole("button", { name: "직책 관리, 직책 3개" }));
    expect(mockPush.mock.calls.map((c) => c[0])).toEqual([
      `/club/term-edit?id=${NOW_TERM}`,
      "/club/term-edit",
      "/club/titles",
    ]);
  });

  it("일반 회원은 보기만 하고 회비 합계가 없다", async () => {
    setClub("member");
    mockSummary.mockResolvedValue(summary(TERMS[0]!));
    await renderScreen(<TermsScreen />);
    expect(await screen.findByRole("button", { name: "총무, 박총무" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^회비 합계/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "직책 관리" })).toBeNull();
    expect(screen.queryByRole("button", { name: "새 임기 만들기" })).toBeNull();
  });

  it("불러오지 못하면 알린다", async () => {
    setClub("member");
    mockTerms.mockRejectedValue(new Error("x"));
    await renderScreen(<TermsScreen />);
    expect(await screen.findByText("임기 정보를 불러오지 못했어요")).toBeTruthy();
  });
});

describe("SCR-433a TitlesScreen (T-120)", () => {
  it("직책을 순서대로 보여주고 회장 직책은 고정이라고 알린다", async () => {
    setClub("owner");
    await renderScreen(<TitlesScreen />);
    expect(
      await screen.findByRole("button", { name: "회장, 회장 · 삭제할 수 없어요" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "고문, 일반 회원 권한" })).toBeTruthy();
    expect(screen.getByText("보관한 직책 1개")).toBeTruthy();
    expect(screen.getByRole("button", { name: "회장 위로" })).toBeDisabled();
  });

  it("아래로 옮기면 전체 순서를 보낸다", async () => {
    setClub("owner");
    mockReorder.mockResolvedValue(undefined);
    await renderScreen(<TitlesScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "총무 아래로" }));
    await waitFor(() =>
      expect(mockReorder).toHaveBeenCalledWith(CLUB, [T_OWNER, T_ADVISER, T_TREASURER]),
    );
  });

  it("직책을 추가한다", async () => {
    setClub("owner");
    mockUpsertTitle.mockResolvedValue("x");
    await renderScreen(<TitlesScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "직책 추가" }));
    await fireEvent.changeText(screen.getByLabelText("직책 이름"), " 홍보이사 ");
    await fireEvent.press(screen.getByRole("radio", { name: "일반 회원 권한" }));
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() =>
      expect(mockUpsertTitle).toHaveBeenCalledWith(CLUB, {
        id: undefined,
        name: "홍보이사",
        role: "member",
      }),
    );
  });

  it("회장 직책은 권한을 고를 수 없고 삭제 버튼이 없다", async () => {
    setClub("owner");
    await renderScreen(<TitlesScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: /^회장, / }));
    expect(screen.getByText("회장 직책의 권한은 바꿀 수 없어요")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "운영진 권한" })).toBeNull();
    expect(screen.queryByRole("button", { name: "직책 삭제" })).toBeNull();
  });

  it("지금 임기에 맡은 사람이 있어 삭제가 거부되면 이유를 알린다", async () => {
    setClub("owner");
    mockArchive.mockRejectedValue({ message: "INVALID_STATE" });
    await renderScreen(<TitlesScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: /^총무, / }));
    await fireEvent.press(screen.getByRole("button", { name: "직책 삭제" }));
    expect(
      await screen.findByText(
        "지금 임기에 이 직책을 맡은 사람이 있어요. 먼저 다른 직책으로 바꿔 주세요",
      ),
    ).toBeTruthy();
    expect(mockArchive).toHaveBeenCalledWith(T_TREASURER);
  });

  it("같은 이름이면 알린다", async () => {
    setClub("owner");
    mockUpsertTitle.mockRejectedValue({ message: "VALIDATION_FAILED" });
    await renderScreen(<TitlesScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "직책 추가" }));
    await fireEvent.changeText(screen.getByLabelText("직책 이름"), "총무");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("이름이 비었거나 같은 이름의 직책이 있어요")).toBeTruthy();
  });

  it("일반 회원은 보기만 한다", async () => {
    setClub("member");
    await renderScreen(<TitlesScreen />);
    expect(await screen.findByText("직책은 운영진만 바꿀 수 있어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "직책 추가" })).toBeNull();
    expect(screen.queryByRole("button", { name: "총무 위로" })).toBeNull();
  });
});

describe("SCR-433 TermEditScreen (T-120)", () => {
  it("지금 임기에 운영진을 추가하고 저장하면 전체 명단을 보낸다", async () => {
    setClub("owner");
    mockParams = { id: NOW_TERM };
    mockUpdateTerm.mockResolvedValue(undefined);
    mockSetOfficers.mockResolvedValue(undefined);
    await renderScreen(<TermEditScreen />);

    expect(await screen.findByRole("button", { name: "총무 박총무, 직책 바꾸기" })).toBeTruthy();
    expect(screen.getByLabelText("임기 이름")).toHaveProp("value", "2026년 운영진");
    await fireEvent.press(screen.getByRole("button", { name: "운영진 추가" }));
    expect(screen.queryByRole("radio", { name: "김운영" })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "이경기" }));
    await fireEvent.press(screen.getByRole("radio", { name: "고문" }));
    expect(await screen.findByRole("button", { name: "고문 이경기, 직책 바꾸기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(mockSetOfficers).toHaveBeenCalledWith(NOW_TERM, [
        { user_id: U_KIM, title_id: T_OWNER },
        { user_id: U_PARK, title_id: T_TREASURER },
        { user_id: U_LEE, title_id: T_ADVISER },
      ]),
    );
    expect(mockUpdateTerm).toHaveBeenCalledWith(NOW_TERM, {
      name: "2026년 운영진",
      starts_on: "2026-01-01",
      ends_on: null,
    });
    expect(mockBack).toHaveBeenCalled();
  });

  it("지금 임기에서 회장을 빼면 저장하지 않고 알린다", async () => {
    setClub("owner");
    mockParams = { id: NOW_TERM };
    await renderScreen(<TermEditScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "회장 김운영 빼기" }));
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    expect(
      await screen.findByText("지금 임기에는 회장 직책을 맡은 사람이 꼭 1명 있어야 해요"),
    ).toBeTruthy();
    expect(mockSetOfficers).not.toHaveBeenCalled();
  });

  it("새 임기는 이름이 있어야 하고, 운영진 없이 만들 수 있다", async () => {
    setClub("owner");
    mockCreateTerm.mockResolvedValue(PAST_TERM);
    await renderScreen(<TermEditScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "저장" }));
    expect(await screen.findByText("임기 이름을 써 주세요")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("임기 이름"), "2027년 운영진");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() =>
      expect(mockCreateTerm).toHaveBeenCalledWith(CLUB, {
        name: "2027년 운영진",
        starts_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        ends_on: null,
      }),
    );
    expect(mockSetOfficers).not.toHaveBeenCalled();
  });
});
