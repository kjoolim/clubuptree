import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";
import { getEventDetail, listClubEvents } from "../events/rsvpApi";
import {
  orderHomeBlocks,
  parseEditorBlocks,
  type HomeBlock,
  type HomeBlockKey,
} from "./homeLayout";
import { pickNextEvent } from "./nextEvent";

export type NextEvent = Awaited<ReturnType<typeof getEventDetail>>;

/** 진행 중인 일정도 다음 일정으로 잡도록 하루 전부터 불러온다 */
const LOOKBACK_MS = 24 * 3_600_000;

/** SCR-101 next_event 블록 (T-021, FR-A05): 다음 일정 1건의 상세(내 응답·참석 수 포함). 없으면 null */
export async function getNextEvent(clubId: string, now: number): Promise<NextEvent | null> {
  const rows = await listClubEvents(clubId, new Date(now - LOOKBACK_MS).toISOString());
  const next = pickNextEvent(rows, now);
  return next ? getEventDetail(next.id) : null;
}

const layoutRowSchema = z.object({
  blocks: z.unknown(),
  template: z.string().nullable().optional(),
});

/** published(또는 미리보기 시 draft) home_layouts 순서로 홈 블록 키 (FR-E03·E04) */
export async function getHomeBlockOrder(
  clubId: string,
  opts?: { preferDraft?: boolean },
): Promise<HomeBlockKey[]> {
  if (opts?.preferDraft) {
    const editor = await getHomeLayoutEditor(clubId);
    return orderHomeBlocks(
      editor.blocks.map((b) => ({
        key: b.key,
        enabled: b.enabled,
        ord: b.ord,
        config: b.config,
      })),
    );
  }
  const { data, error } = await getSupabase()
    .from("home_layouts")
    .select("blocks, template")
    .eq("club_id", clubId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  if (!data) return orderHomeBlocks(null);
  const row = layoutRowSchema.parse(data);
  return orderHomeBlocks(row.blocks);
}

const coverSchema = z.object({
  name: z.string(),
  theme_color: z.string(),
  intro: z.string().nullable(),
  founded_on: z.string().nullable(),
  club_level: z.number().int(),
});

export type ClubCoverInfo = z.infer<typeof coverSchema> & { memberCount: number };

/** SCR-101 커버: 색·창단·회원 수·클럽 레벨·소개(정기모임) */
export async function getClubCoverInfo(clubId: string): Promise<ClubCoverInfo> {
  const supabase = getSupabase();
  const [club, members] = await Promise.all([
    supabase
      .from("clubs")
      .select("name, theme_color, intro, founded_on, club_level")
      .eq("id", clubId)
      .single(),
    supabase
      .from("club_members")
      .select("user_id", { count: "exact", head: true })
      .eq("club_id", clubId)
      .eq("status", "active"),
  ]);
  if (club.error) throw club.error;
  if (members.error) throw members.error;
  return {
    ...coverSchema.parse(club.data),
    memberCount: members.count ?? 0,
  };
}

const layoutSnapshotSchema = z
  .object({
    id: z.string().uuid(),
    blocks: z.unknown(),
    template: z.string().nullable().optional(),
    published_at: z.string().nullable().optional(),
    created_at: z.string().optional(),
  })
  .nullable();

const getHomeLayoutSchema = z.object({
  published: layoutSnapshotSchema,
  draft: layoutSnapshotSchema,
  can_revert: z.boolean(),
  is_admin: z.boolean(),
});

export type HomeLayoutEditor = {
  blocks: HomeBlock[];
  draftId: string | null;
  template: string | null;
  canRevert: boolean;
  customText: string;
};

/** SCR-106: 초안 있으면 초안, 없으면 published (FR-E02·E04) */
export async function getHomeLayoutEditor(clubId: string): Promise<HomeLayoutEditor> {
  const { data, error } = await getSupabase().rpc("get_home_layout", { p_club_id: clubId });
  if (error) throw error;
  const row = getHomeLayoutSchema.parse(data);
  const source = row.draft ?? row.published;
  const blocks = parseEditorBlocks(source?.blocks ?? null);
  const custom = blocks.find((b) => b.key === "custom_text");
  return {
    blocks,
    draftId: row.draft?.id ?? null,
    template: source?.template ?? null,
    canRevert: row.can_revert,
    customText: custom?.config.text ?? "",
  };
}

export async function saveHomeLayoutDraft(
  clubId: string,
  blocks: unknown[],
  template?: string | null,
  expectedVersion?: string | null,
): Promise<string> {
  const { data, error } = await getSupabase().rpc("save_home_layout_draft", {
    p_club_id: clubId,
    p_blocks: blocks,
    p_template: template ?? null,
    p_expected_version: expectedVersion ?? null,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function publishHomeLayout(layoutId: string): Promise<void> {
  const { error } = await getSupabase().rpc("publish_home_layout", { p_layout_id: layoutId });
  if (error) throw error;
}

export async function revertHomeLayout(clubId: string): Promise<void> {
  const { error } = await getSupabase().rpc("revert_home_layout", { p_club_id: clubId });
  if (error) throw error;
}

/** 켜진 custom_text 본문 (published) */
export async function getPublishedCustomText(clubId: string): Promise<string | null> {
  const { data, error } = await getSupabase()
    .from("home_layouts")
    .select("blocks")
    .eq("club_id", clubId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const blocks = parseEditorBlocks(layoutRowSchema.parse(data).blocks);
  const custom = blocks.find((b) => b.key === "custom_text" && b.enabled);
  const text = custom?.config.text?.trim();
  return text ? text : null;
}
