import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { setLocale } from "../../../lib/i18n";
import { ThemeProvider } from "../../../ui/theme";
import { AccountLinkScreen } from "../screens/AccountLinkScreen";

const mockReplace = jest.fn();
const mockSignInWithOAuth = jest.fn();
const mockSignOut = jest.fn();
const mockLoadPending = jest.fn();
const mockSavePending = jest.fn();
const mockClearPending = jest.fn();
const mockFetchStatus = jest.fn();
const mockCleanup = jest.fn();
let mockUser: object | null = null;

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  Redirect: ({ href }: { href: string }) => {
    mockReplace(href);
    return null;
  },
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({
    ready: true,
    session: mockUser ? { access_token: "x" } : null,
    user: mockUser,
    signInWithOAuth: (p: string) => mockSignInWithOAuth(p),
    signOut: () => mockSignOut(),
  }),
}));

jest.mock("../pendingLink", () => ({
  loadPendingLink: () => mockLoadPending(),
  savePendingLink: (v: unknown) => mockSavePending(v),
  clearPendingLink: () => mockClearPending(),
}));

jest.mock("../api", () => {
  class AccountCleanupError extends Error {
    mockCode: string;
    constructor(mockCode: string) {
      super(mockCode);
      this.mockCode = mockCode;
    }
    get code() {
      return this.mockCode;
    }
  }
  return {
    AccountCleanupError,
    fetchAccountStatus: () => mockFetchStatus(),
    cleanupNewAccount: () => mockCleanup(),
  };
});

async function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider initialMode="light">
          <AccountLinkScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe("SCR-012b 이미 가입된 이메일 (T-010d, 목업 AccountLink)", () => {
  beforeEach(async () => {
    await setLocale("ko");
    jest.clearAllMocks();
    mockUser = null;
    mockLoadPending.mockResolvedValue(null);
    mockSavePending.mockResolvedValue(undefined);
    mockClearPending.mockResolvedValue(undefined);
    mockSignOut.mockResolvedValue(undefined);
    mockSignInWithOAuth.mockResolvedValue(undefined);
    mockCleanup.mockResolvedValue(undefined);
  });

  it("카카오 미인증 이메일이 이메일 인증번호 계정 것이면: 안내 후 그 이메일로 로그인하러 간다 (TC-AUTH-05)", async () => {
    mockLoadPending.mockResolvedValue({
      provider: "kakao",
      email: "minjun@example.com",
      providers: ["email"],
      stage: "confirm",
      createdAt: 0,
    });
    const { findByText, getByText, getByRole } = await renderScreen();
    expect(await findByText("minjun@example.com")).toBeTruthy();
    expect(getByRole("header", { name: "이미 가입된 이메일이에요" })).toBeTruthy();
    expect(
      getByText(/원래 방법으로 한 번 로그인하면 카카오 로그인을 같은 계정에 연결해요/),
    ).toBeTruthy();
    expect(getByText("연결하면")).toBeTruthy();
    expect(getByText("· 클럽·기록·레벨은 그대로 한 계정에 있어요")).toBeTruthy();

    await fireEvent.press(getByRole("button", { name: "이메일 인증번호로 로그인해서 연결" }));

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: "/login",
        params: { email: "minjun@example.com" },
      }),
    );
    expect(mockSavePending).toHaveBeenCalledWith({
      provider: "kakao",
      email: "minjun@example.com",
      providers: ["email"],
      stage: "link",
    });
    expect(mockCleanup).not.toHaveBeenCalled();
  });

  it("원래 계정이 카카오면 카카오 가이드 버튼으로 로그인하러 간다 (목업)", async () => {
    mockLoadPending.mockResolvedValue({
      provider: "google",
      email: "minjun@example.com",
      providers: ["kakao"],
      stage: "confirm",
      createdAt: 0,
    });
    const { findByRole } = await renderScreen();
    await fireEvent.press(await findByRole("button", { name: "카카오로 로그인해서 연결" }));
    await waitFor(() => expect(mockSignInWithOAuth).toHaveBeenCalledWith("kakao"));
  });

  it("자동 연결 안 된 새 계정(세션)이면 빈 계정을 먼저 지우고 로그아웃한 뒤 원래 수단으로 간다 (TC-AUTH-02)", async () => {
    mockUser = { id: "b", identities: [{ identity_data: { email: "A@X.com" } }] };
    mockFetchStatus.mockResolvedValue({
      email: null,
      email_verified: false,
      providers: ["kakao"],
      needs_email: true,
      conflict: { providers: ["google"] },
    });
    const { findByRole } = await renderScreen();
    await fireEvent.press(await findByRole("button", { name: "Google로 로그인해서 연결" }));
    await waitFor(() => expect(mockSignInWithOAuth).toHaveBeenCalledWith("google"));
    expect(mockCleanup).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSavePending).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "kakao", email: "a@x.com", stage: "link" }),
    );
  });

  it("새 계정에 기록이 있으면 지우지 않고 운영 문의 안내 (TC-AUTH-06)", async () => {
    const { AccountCleanupError } = jest.requireMock("../api") as {
      AccountCleanupError: new (code: string) => Error;
    };
    mockUser = { id: "b", identities: [] };
    mockFetchStatus.mockResolvedValue({
      email: null,
      email_verified: false,
      providers: ["kakao"],
      needs_email: true,
      conflict: { providers: ["email"] },
    });
    mockCleanup.mockRejectedValue(new AccountCleanupError("ACCOUNT_NOT_EMPTY"));
    const { findByRole, findByText } = await renderScreen();
    await fireEvent.press(
      await findByRole("button", { name: "이메일 인증번호로 로그인해서 연결" }),
    );
    expect(await findByText(/이미 기록이 있어 자동으로 정리할 수 없어요/)).toBeTruthy();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockSavePending).not.toHaveBeenCalled();
  });

  it("[다른 이메일로 새로 시작]은 진행 상태를 지우고 로그인 화면으로", async () => {
    mockLoadPending.mockResolvedValue({
      provider: "kakao",
      email: "a@x.com",
      providers: ["email"],
      stage: "confirm",
      createdAt: 0,
    });
    const { findByRole } = await renderScreen();
    await fireEvent.press(await findByRole("button", { name: "다른 이메일로 새로 시작" }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
    expect(mockClearPending).toHaveBeenCalled();
  });

  it("연결할 게 없으면 들어오지 않는다", async () => {
    await renderScreen();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login"));
  });
});
