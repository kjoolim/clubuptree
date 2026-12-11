import { z } from "zod";

import { keyValueStore } from "../../lib/platform/keyValueStore";
import { getSupabase } from "../../lib/supabase/client";

export type SetupStep = "club" | "place" | "event" | "members";

export type ClubSetupStatus = { steps: Record<SetupStep, boolean>; memberCount: number };

const countSchema = z.number().int().nonnegative();

/**
 * SCR-101a 새 클럽 시작 카드: 완료 판단은 서버 데이터만 쓴다 (T-007b ③).
 * 장소 1개 이상(보관 제외), 일정 1개 이상, 회원 2명 이상 — 명부 회원도 club_members 줄이라 여기서 함께 센다.
 */
export async function getClubSetupStatus(clubId: string): Promise<ClubSetupStatus> {
  const supabase = getSupabase();
  const [places, events, members] = await Promise.all([
    supabase
      .from("club_places")
      .select("id", { count: "exact", head: true })
      .eq("club_id", clubId)
      .is("archived_at", null),
    supabase.from("events").select("id", { count: "exact", head: true }).eq("club_id", clubId),
    supabase
      .from("club_members")
      .select("user_id", { count: "exact", head: true })
      .eq("club_id", clubId)
      .eq("status", "active"),
  ]);
  for (const res of [places, events, members]) if (res.error) throw res.error;
  const memberCount = countSchema.parse(members.count ?? 0);
  return {
    steps: {
      club: true,
      place: countSchema.parse(places.count ?? 0) >= 1,
      event: countSchema.parse(events.count ?? 0) >= 1,
      members: memberCount >= 2,
    },
    memberCount,
  };
}

function dismissKey(clubId: string, userId: string) {
  return `home:setup-dismissed:${clubId}:${userId}`;
}

export async function isSetupCardDismissed(clubId: string, userId: string): Promise<boolean> {
  return (await keyValueStore.getItem(dismissKey(clubId, userId))) === "1";
}

export async function dismissSetupCard(clubId: string, userId: string): Promise<void> {
  await keyValueStore.setItem(dismissKey(clubId, userId), "1");
}
