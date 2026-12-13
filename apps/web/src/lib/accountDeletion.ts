"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

/** T-083 / T-090 동일 RPC (05_API §2.0, FR-W08) */

export type AccountDeletionStatus = {
  status: "none" | "pending" | "done";
  scheduled_at: string | null;
};

export type BlockedClub = {
  club_id: string;
  name: string;
  solo: boolean;
};

export class AccountDeletionError extends Error {
  readonly code: string;
  readonly blockedClubs: BlockedClub[];
  readonly soloClubs: BlockedClub[];

  constructor(code: string, blockedClubs: BlockedClub[] = [], soloClubs: BlockedClub[] = []) {
    super(code);
    this.code = code;
    this.blockedClubs = blockedClubs;
    this.soloClubs = soloClubs;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function parseBlockedClub(v: unknown): BlockedClub | null {
  if (!isRecord(v)) return null;
  const club_id = typeof v.club_id === "string" ? v.club_id : null;
  const name = typeof v.name === "string" ? v.name : null;
  if (!club_id || !name) return null;
  return { club_id, name, solo: v.solo === true };
}

function parseClubList(v: unknown): BlockedClub[] {
  if (!Array.isArray(v)) return [];
  return v.map(parseBlockedClub).filter((c): c is BlockedClub => c != null);
}

function parseOwnerTransferDetail(error: unknown): {
  blockedClubs: BlockedClub[];
  soloClubs: BlockedClub[];
} {
  const details = (error as { details?: unknown }).details;
  if (typeof details !== "string") return { blockedClubs: [], soloClubs: [] };
  try {
    const parsed = JSON.parse(details) as {
      blocked_clubs?: unknown;
      solo_clubs?: unknown;
    };
    return {
      blockedClubs: parseClubList(parsed.blocked_clubs),
      soloClubs: parseClubList(parsed.solo_clubs),
    };
  } catch {
    return { blockedClubs: [], soloClubs: [] };
  }
}

export function parseAccountDeletionStatus(data: unknown): AccountDeletionStatus {
  if (!isRecord(data)) return { status: "none", scheduled_at: null };
  const status =
    data.status === "pending" || data.status === "done" || data.status === "none"
      ? data.status
      : "none";
  const scheduled_at = typeof data.scheduled_at === "string" ? data.scheduled_at : null;
  return { status, scheduled_at };
}

export async function fetchAccountDeletionStatus(
  client: SupabaseClient,
): Promise<AccountDeletionStatus> {
  const { data, error } = await client.rpc("get_account_deletion_status");
  if (error) throw error;
  return parseAccountDeletionStatus(data);
}

export async function requestAccountDeletion(
  client: SupabaseClient,
  input: { reason?: string | null; deleteSoloClubs?: boolean },
): Promise<{ scheduled_at: string }> {
  const { data, error } = await client.rpc("request_account_deletion", {
    p_reason: input.reason ?? null,
    p_delete_solo_clubs: input.deleteSoloClubs ?? false,
  });
  if (error) {
    const code = (error as { message?: string }).message ?? "INTERNAL";
    if (code.includes("OWNER_TRANSFER_REQUIRED")) {
      const { blockedClubs, soloClubs } = parseOwnerTransferDetail(error);
      throw new AccountDeletionError("OWNER_TRANSFER_REQUIRED", blockedClubs, soloClubs);
    }
    throw new AccountDeletionError(code);
  }
  if (!isRecord(data) || typeof data.scheduled_at !== "string") {
    throw new AccountDeletionError("INTERNAL");
  }
  return { scheduled_at: data.scheduled_at };
}

export async function cancelAccountDeletion(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc("cancel_account_deletion");
  if (error) {
    throw new AccountDeletionError((error as { message?: string }).message ?? "INTERNAL");
  }
}
