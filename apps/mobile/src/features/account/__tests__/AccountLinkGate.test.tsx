import { render, waitFor } from "@testing-library/react-native";

import { AccountLinkGate } from "../AccountLinkGate";

const mockReplace = jest.fn();
const mockLinkProvider = jest.fn();
const mockLoadPending = jest.fn();
const mockClearPending = jest.fn();
const mockFetchStatus = jest.fn();
let mockPath = "/home";
let mockUser: { id: string } | null = { id: "a" };

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPath,
}));

jest.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({
    ready: true,
    user: mockUser,
    linkProvider: (p: string) => mockLinkProvider(p),
  }),
}));

jest.mock("../pendingLink", () => ({
  loadPendingLink: () => mockLoadPending(),
  clearPendingLink: () => mockClearPending(),
}));

jest.mock("../api", () => ({ fetchAccountStatus: () => mockFetchStatus() }));

const NO_CONFLICT = {
  email: "a@x.com",
  email_verified: true,
  providers: ["email"],
  needs_email: false,
  conflict: null,
};

describe("로그인 직후 계정 확인 (FR-A34, 03 §5.1a)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPath = "/home";
    mockUser = { id: "a" };
    mockLoadPending.mockResolvedValue(null);
    mockClearPending.mockResolvedValue(undefined);
    mockLinkProvider.mockResolvedValue(undefined);
    mockFetchStatus.mockResolvedValue(NO_CONFLICT);
  });

  it("원래 계정으로 로그인하고 돌아오면 새 수단을 그 계정에 연결한다", async () => {
    mockLoadPending.mockResolvedValue({
      provider: "kakao",
      email: "a@x.com",
      providers: ["email"],
      stage: "link",
      createdAt: 0,
    });
    await render(<AccountLinkGate />);
    await waitFor(() => expect(mockLinkProvider).toHaveBeenCalledWith("kakao"));
    expect(mockClearPending).toHaveBeenCalled();
    expect(mockFetchStatus).not.toHaveBeenCalled();
  });

  it("같은 이메일 계정이 따로 있으면 /account-link로 보낸다", async () => {
    mockFetchStatus.mockResolvedValue({ ...NO_CONFLICT, conflict: { providers: ["google"] } });
    await render(<AccountLinkGate />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/account-link"));
  });

  it("충돌이 없거나 상태를 못 읽어도 앱 사용을 막지 않는다", async () => {
    await render(<AccountLinkGate />);
    await waitFor(() => expect(mockFetchStatus).toHaveBeenCalled());
    mockFetchStatus.mockRejectedValue(new Error("x"));
    mockUser = { id: "b" };
    await render(<AccountLinkGate />);
    await waitFor(() => expect(mockFetchStatus).toHaveBeenCalledTimes(2));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("로그인 전에는 아무것도 하지 않는다", async () => {
    mockUser = null;
    await render(<AccountLinkGate />);
    expect(mockLoadPending).not.toHaveBeenCalled();
  });
});
