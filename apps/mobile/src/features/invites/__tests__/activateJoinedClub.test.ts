import { activateJoinedClub } from "../activateJoinedClub";

const mockList = jest.fn();
const mockSelect = jest.fn();
const mockSetClubs = jest.fn();

jest.mock("../../club/membersApi", () => ({
  listMyClubs: () => mockList(),
}));

jest.mock("../../club/selectActiveClub", () => ({
  selectActiveClub: (...args: unknown[]) => mockSelect(...args),
}));

jest.mock("../../club/clubStore", () => ({
  useClubStore: {
    getState: () => ({ setClubs: mockSetClubs }),
  },
}));

describe("activateJoinedClub (FLOW-01)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("내 클럽 목록을 다시 읽고 가입한 클럽을 활성으로 둔다", async () => {
    mockList.mockResolvedValue([
      {
        id: "c1111111-1111-4111-8111-111111111111",
        name: "새클럽",
        sport: "jokgu",
        role: "member",
        level: 1,
      },
    ]);
    mockSelect.mockResolvedValue(undefined);

    await activateJoinedClub("u1111111-1111-4111-8111-111111111111", "c1111111-1111-4111-8111-111111111111");

    expect(mockSetClubs).toHaveBeenCalledWith([
      {
        id: "c1111111-1111-4111-8111-111111111111",
        name: "새클럽",
        sport: "jokgu",
        role: "member",
        level: 1,
      },
    ]);
    expect(mockSelect).toHaveBeenCalledWith(
      "u1111111-1111-4111-8111-111111111111",
      "c1111111-1111-4111-8111-111111111111",
    );
  });
});
