import { consentRate, closesAtIso, hasConsented, liveVoteTally, myBallot, pct } from "../voteView";

const VOTE = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  club_id: "c1111111-1111-4111-8111-111111111111",
  proposal_version_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  opens_at: "2026-06-01T00:00:00.000Z",
  closes_at: "2026-06-08T00:00:00.000Z",
  pass_ratio: 0.5,
  quorum_ratio: 0.5,
  status: "open" as const,
};

describe("voteView (T-065)", () => {
  it("마감 전 표로 집계하고 가결 여부를 본다", () => {
    const r = liveVoteTally(
      VOTE,
      [
        { vote_id: VOTE.id, user_id: "u1", choice: "yes", cast_at: VOTE.opens_at },
        { vote_id: VOTE.id, user_id: "u2", choice: "yes", cast_at: VOTE.opens_at },
        { vote_id: VOTE.id, user_id: "u3", choice: "no", cast_at: VOTE.opens_at },
      ],
      5,
    );
    expect(r.yes).toBe(2);
    expect(r.no).toBe(1);
    expect(r.voted).toBe(3);
    expect(r.passed).toBe(true);
  });

  it("마감 결과가 있으면 그걸 쓴다", () => {
    const r = liveVoteTally(
      {
        ...VOTE,
        status: "passed",
        result: {
          yes: 4,
          no: 0,
          voted: 4,
          members: 4,
          yes_ratio: 1,
          turnout: 1,
          pass_ratio: 0.5,
          quorum_ratio: 0,
          passed: true,
        },
      },
      [],
      99,
    );
    expect(r.yes).toBe(4);
    expect(r.members).toBe(4);
  });

  it("내 표와 동의 여부를 찾는다", () => {
    expect(
      myBallot([{ vote_id: VOTE.id, user_id: "u1", choice: "no", cast_at: VOTE.opens_at }], "u1")
        ?.choice,
    ).toBe("no");
    expect(
      hasConsented(
        [{ club_id: VOTE.club_id, user_id: "u1", version_id: "v1", consented_at: VOTE.opens_at }],
        "u1",
        "v1",
      ),
    ).toBe(true);
    expect(
      consentRate(
        [{ club_id: VOTE.club_id, user_id: "u1", version_id: "v1", consented_at: VOTE.opens_at }],
        4,
      ),
    ).toEqual({
      acked: 1,
      total: 4,
      pct: 25,
    });
    expect(pct(0.6)).toBe(60);
    expect(closesAtIso(7, Date.parse("2026-06-01T00:00:00.000Z"))).toBe("2026-06-08T00:00:00.000Z");
  });
});
