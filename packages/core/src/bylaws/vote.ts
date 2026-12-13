/**
 * 회칙 개정 투표 집계 (T-065, FR-F05, TC-DB-BY-02·03).
 * 찬성 비율은 투표한 사람 기준, 정족수는 활성 회원 대비 투표율.
 * 표가 0이면 가결되지 않는다.
 */

export type BylawVoteTallyInput = {
  memberCount: number;
  yesCount: number;
  noCount: number;
  passRatio: number;
  quorumRatio: number;
};

export type BylawVoteTally = {
  voted: number;
  turnout: number;
  yesRatio: number;
  quorumMet: boolean;
  passed: boolean;
};

export function tallyBylawVote(input: BylawVoteTallyInput): BylawVoteTally {
  const voted = input.yesCount + input.noCount;
  const turnout = input.memberCount <= 0 ? 0 : voted / input.memberCount;
  const yesRatio = voted <= 0 ? 0 : input.yesCount / voted;
  const quorumMet = turnout >= input.quorumRatio;
  const passed = voted > 0 && quorumMet && yesRatio >= input.passRatio;
  return { voted, turnout, yesRatio, quorumMet, passed };
}
