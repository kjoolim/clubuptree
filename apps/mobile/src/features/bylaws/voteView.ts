import { tallyBylawVote } from "@clubuptree/core";

import type { BylawBallotRow, BylawConsentRow, BylawVoteRow } from "./voteApi";

export function liveVoteTally(vote: BylawVoteRow, ballots: BylawBallotRow[], memberCount: number) {
  if (vote.result) return vote.result;
  const yes = ballots.filter((b) => b.choice === "yes").length;
  const no = ballots.filter((b) => b.choice === "no").length;
  const r = tallyBylawVote({
    memberCount,
    yesCount: yes,
    noCount: no,
    passRatio: Number(vote.pass_ratio),
    quorumRatio: Number(vote.quorum_ratio),
  });
  return {
    yes,
    no,
    voted: r.voted,
    members: memberCount,
    yes_ratio: r.yesRatio,
    turnout: r.turnout,
    pass_ratio: Number(vote.pass_ratio),
    quorum_ratio: Number(vote.quorum_ratio),
    passed: r.passed,
  };
}

export function myBallot(ballots: BylawBallotRow[], userId: string | null) {
  if (!userId) return null;
  return ballots.find((b) => b.user_id === userId) ?? null;
}

export function consentRate(consents: BylawConsentRow[], memberCount: number) {
  const acked = consents.length;
  const total = memberCount;
  const pct = total <= 0 ? 0 : Math.round((acked / total) * 100);
  return { acked, total, pct };
}

export function hasConsented(
  consents: BylawConsentRow[],
  userId: string | null,
  versionId: string | null,
) {
  if (!userId || !versionId) return false;
  return consents.some((c) => c.user_id === userId && c.version_id === versionId);
}

export function pct(n: number) {
  return Math.round(n * 100);
}

export function closesAtIso(days: number, nowMs: number) {
  return new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString();
}
