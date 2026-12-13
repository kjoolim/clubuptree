import { __setSupabaseForTest } from "../../../lib/supabase/client";
import {
  castBylawBallot,
  consentBylaw,
  getBylawVote,
  getBylawVoteResult,
  listBylawBallots,
  listBylawConsents,
  listBylawVotes,
  openBylawVote,
} from "../voteApi";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const VOTE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const VERSION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const USER = "11111111-1111-4111-8111-111111111111";

const voteRow = {
  id: VOTE,
  club_id: CLUB,
  proposal_version_id: VERSION,
  opens_at: "2026-06-01T00:00:00.000Z",
  closes_at: "2026-06-08T00:00:00.000Z",
  pass_ratio: 0.5,
  quorum_ratio: 0,
  status: "open",
  result: null,
};

describe("voteApi (T-065)", () => {
  afterEach(() => __setSupabaseForTest(null));

  it("open_bylaw_vote RPC로 투표를 연다", async () => {
    const rpc = jest.fn(async () => ({ data: VOTE, error: null }));
    __setSupabaseForTest({ rpc } as never);
    await expect(
      openBylawVote({
        versionId: VERSION,
        closesAt: voteRow.closes_at,
        passRatio: 0.5,
        quorumRatio: 0,
      }),
    ).resolves.toBe(VOTE);
    expect(rpc).toHaveBeenCalledWith("open_bylaw_vote", {
      p_version_id: VERSION,
      p_closes_at: voteRow.closes_at,
      p_pass_ratio: 0.5,
      p_quorum_ratio: 0,
    });
  });

  it("get_bylaw_vote_result는 집계만 받는다", async () => {
    const tally = {
      yes: 2,
      no: 1,
      voted: 3,
      members: 3,
      yes_ratio: 2 / 3,
      turnout: 1,
      pass_ratio: 0.5,
      quorum_ratio: 0,
      passed: true,
    };
    const rpc = jest.fn(async () => ({ data: tally, error: null }));
    __setSupabaseForTest({ rpc } as never);
    await expect(getBylawVoteResult(VOTE)).resolves.toMatchObject({ yes: 2, no: 1, voted: 3 });
    expect(rpc).toHaveBeenCalledWith("get_bylaw_vote_result", { p_vote_id: VOTE });
  });

  it("cast_bylaw_ballot·consent_bylaw RPC를 호출한다", async () => {
    const rpc = jest.fn(async () => ({ data: null, error: null }));
    __setSupabaseForTest({ rpc } as never);
    await castBylawBallot(VOTE, "yes");
    await consentBylaw(VERSION);
    expect(rpc).toHaveBeenNthCalledWith(1, "cast_bylaw_ballot", {
      p_vote_id: VOTE,
      p_choice: "yes",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "consent_bylaw", { p_version_id: VERSION });
  });

  it("투표·표·동의 행을 zod로 검증한다", async () => {
    __setSupabaseForTest({
      from: (table: string) => {
        if (table === "bylaw_votes") {
          return {
            select: () => ({
              eq: () => ({
                order: async () => ({ data: [voteRow], error: null }),
                maybeSingle: async () => ({ data: voteRow, error: null }),
              }),
            }),
          };
        }
        if (table === "bylaw_ballots") {
          return {
            select: () => ({
              eq: async () => ({
                data: [{ vote_id: VOTE, user_id: USER, choice: "yes", cast_at: voteRow.opens_at }],
                error: null,
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({
                data: [
                  {
                    club_id: CLUB,
                    user_id: USER,
                    version_id: VERSION,
                    consented_at: voteRow.opens_at,
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      },
    } as never);

    await expect(listBylawVotes(CLUB)).resolves.toEqual([voteRow]);
    await expect(getBylawVote(VOTE)).resolves.toEqual(voteRow);
    await expect(listBylawBallots(VOTE)).resolves.toHaveLength(1);
    await expect(listBylawConsents(CLUB, VERSION)).resolves.toHaveLength(1);
  });
});
