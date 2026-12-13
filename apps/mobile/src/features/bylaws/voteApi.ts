import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const tallySchema = z.object({
  yes: z.coerce.number(),
  no: z.coerce.number(),
  voted: z.coerce.number(),
  members: z.coerce.number(),
  yes_ratio: z.coerce.number(),
  turnout: z.coerce.number(),
  pass_ratio: z.coerce.number(),
  quorum_ratio: z.coerce.number(),
  passed: z.boolean(),
});

const voteSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  proposal_version_id: z.string().uuid(),
  opens_at: z.string(),
  closes_at: z.string(),
  pass_ratio: z.coerce.number(),
  quorum_ratio: z.coerce.number(),
  status: z.enum(["open", "passed", "rejected", "cancelled"]),
  result: tallySchema.nullable().optional(),
});

const ballotSchema = z.object({
  vote_id: z.string().uuid(),
  user_id: z.string().uuid(),
  choice: z.enum(["yes", "no"]),
  cast_at: z.string(),
});

const consentSchema = z.object({
  club_id: z.string().uuid(),
  user_id: z.string().uuid(),
  version_id: z.string().uuid(),
  consented_at: z.string(),
});

export type BylawVoteTally = z.infer<typeof tallySchema>;
export type BylawVoteRow = z.infer<typeof voteSchema>;
export type BylawBallotRow = z.infer<typeof ballotSchema>;
export type BylawConsentRow = z.infer<typeof consentSchema>;

export async function listBylawVotes(clubId: string) {
  const { data, error } = await getSupabase()
    .from("bylaw_votes")
    .select(
      "id,club_id,proposal_version_id,opens_at,closes_at,pass_ratio,quorum_ratio,status,result",
    )
    .eq("club_id", clubId)
    .order("opens_at", { ascending: false });
  if (error) throw error;
  return z.array(voteSchema).parse(data ?? []);
}

export async function getBylawVote(voteId: string) {
  const { data, error } = await getSupabase()
    .from("bylaw_votes")
    .select(
      "id,club_id,proposal_version_id,opens_at,closes_at,pass_ratio,quorum_ratio,status,result",
    )
    .eq("id", voteId)
    .maybeSingle();
  if (error) throw error;
  return data ? voteSchema.parse(data) : null;
}

/** 집계만. 누가 찬성·반대했는지는 돌려주지 않는다. */
export async function getBylawVoteResult(voteId: string) {
  const { data, error } = await getSupabase().rpc("get_bylaw_vote_result", {
    p_vote_id: voteId,
  });
  if (error) throw error;
  return tallySchema.parse(data);
}

/** RLS가 본인 표만 돌려준다. */
export async function listBylawBallots(voteId: string) {
  const { data, error } = await getSupabase()
    .from("bylaw_ballots")
    .select("vote_id,user_id,choice,cast_at")
    .eq("vote_id", voteId);
  if (error) throw error;
  return z.array(ballotSchema).parse(data ?? []);
}

export async function listBylawConsents(clubId: string, versionId: string) {
  const { data, error } = await getSupabase()
    .from("bylaw_consents")
    .select("club_id,user_id,version_id,consented_at")
    .eq("club_id", clubId)
    .eq("version_id", versionId);
  if (error) throw error;
  return z.array(consentSchema).parse(data ?? []);
}

export async function openBylawVote(input: {
  versionId: string;
  closesAt: string;
  passRatio: number;
  quorumRatio: number;
}) {
  const { data, error } = await getSupabase().rpc("open_bylaw_vote", {
    p_version_id: input.versionId,
    p_closes_at: input.closesAt,
    p_pass_ratio: input.passRatio,
    p_quorum_ratio: input.quorumRatio,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function castBylawBallot(voteId: string, choice: "yes" | "no") {
  const { error } = await getSupabase().rpc("cast_bylaw_ballot", {
    p_vote_id: voteId,
    p_choice: choice,
  });
  if (error) throw error;
}

export async function consentBylaw(versionId: string) {
  const { error } = await getSupabase().rpc("consent_bylaw", {
    p_version_id: versionId,
  });
  if (error) throw error;
}
