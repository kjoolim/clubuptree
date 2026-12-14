import { getAnonClient } from "./supabase";

export type Sport = "golf" | "jokgu" | "badminton";

export type ClubPreview = {
  id: string;
  name: string;
  sport: Sport;
  region?: string | null;
  emblem_path?: string | null;
  intro?: string | null;
  member_count?: number;
};

export type InvitePreview = {
  code: string;
  club: ClubPreview;
  member_count: number;
  requires_bylaw_consent: boolean;
  require_real_name: boolean;
  join_mode: string;
  expires_at: string | null;
  next_event: {
    title: string;
    starts_at: string;
    place_name: string | null;
    kind: string;
    round_kind: string | null;
  } | null;
};

export type ShareDenied = {
  allowed: false;
  reason: string;
  club: { id: string; name: string; sport: Sport };
};

export type EventPreview =
  | ShareDenied
  | {
      allowed: true;
      club: ClubPreview;
      event: {
        id: string;
        title: string;
        starts_at: string;
        ends_at: string | null;
        place_name: string | null;
        kind: string;
        round_kind: string | null;
        cancelled: boolean;
      };
    };

export type MatchPreview =
  | ShareDenied
  | {
      allowed: true;
      club: ClubPreview;
      match: {
        id: string;
        sport: Sport;
        played_at: string;
        status: string;
        sets: { set_no: number; side1: number; side2: number }[];
      };
    };

export type BylawPreview =
  | ShareDenied
  | {
      allowed: true;
      club: ClubPreview;
      article: { ref: string; title: string | null; body: string | null } | null;
      content_available: boolean;
    };

export type PreviewError = { error: "invalid" | "not_found" | "unavailable" };

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function asSport(v: unknown): Sport {
  if (v === "golf" || v === "jokgu" || v === "badminton") return v;
  return "jokgu";
}

function parseClub(raw: unknown): ClubPreview | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.name !== "string") return null;
  return {
    id: raw.id,
    name: raw.name,
    sport: asSport(raw.sport),
    region: typeof raw.region === "string" ? raw.region : null,
    emblem_path: typeof raw.emblem_path === "string" ? raw.emblem_path : null,
    intro: typeof raw.intro === "string" ? raw.intro : null,
    member_count: typeof raw.member_count === "number" ? raw.member_count : undefined,
  };
}

export async function fetchInvitePreview(
  code: string,
): Promise<InvitePreview | PreviewError> {
  const client = getAnonClient();
  if (!client) return { error: "unavailable" };
  const { data, error } = await client.rpc("preview_invite", { p_code: code });
  if (error) return { error: "invalid" };
  if (!isRecord(data)) return { error: "invalid" };
  const club = parseClub(data.club);
  if (!club || typeof data.code !== "string") return { error: "invalid" };
  const next = isRecord(data.next_event)
    ? {
        title: String(data.next_event.title ?? ""),
        starts_at: String(data.next_event.starts_at ?? ""),
        place_name:
          typeof data.next_event.place_name === "string" ? data.next_event.place_name : null,
        kind: String(data.next_event.kind ?? "regular"),
        round_kind:
          typeof data.next_event.round_kind === "string" ? data.next_event.round_kind : null,
      }
    : null;
  return {
    code: data.code,
    club,
    member_count: Number(data.member_count ?? 0),
    requires_bylaw_consent: Boolean(data.requires_bylaw_consent),
    require_real_name: Boolean(data.require_real_name),
    join_mode: String(data.join_mode ?? "auto"),
    expires_at: typeof data.expires_at === "string" ? data.expires_at : null,
    next_event: next && next.title && next.starts_at ? next : null,
  };
}

export async function fetchEventPreview(id: string): Promise<EventPreview | PreviewError> {
  const client = getAnonClient();
  if (!client) return { error: "unavailable" };
  const { data, error } = await client.rpc("preview_event", { p_event_id: id });
  if (error) return { error: "not_found" };
  if (!isRecord(data)) return { error: "not_found" };
  if (data.allowed === false) {
    const club = parseClub(data.club);
    if (!club) return { error: "not_found" };
    return { allowed: false, reason: String(data.reason ?? "SHARE_DISABLED"), club };
  }
  const club = parseClub(data.club);
  const ev = data.event;
  if (!club || !isRecord(ev) || typeof ev.id !== "string" || typeof ev.title !== "string") {
    return { error: "not_found" };
  }
  return {
    allowed: true,
    club,
    event: {
      id: ev.id,
      title: ev.title,
      starts_at: String(ev.starts_at ?? ""),
      ends_at: typeof ev.ends_at === "string" ? ev.ends_at : null,
      place_name: typeof ev.place_name === "string" ? ev.place_name : null,
      kind: String(ev.kind ?? "regular"),
      round_kind: typeof ev.round_kind === "string" ? ev.round_kind : null,
      cancelled: Boolean(ev.cancelled),
    },
  };
}

export async function fetchMatchPreview(id: string): Promise<MatchPreview | PreviewError> {
  const client = getAnonClient();
  if (!client) return { error: "unavailable" };
  const { data, error } = await client.rpc("preview_match", { p_match_id: id });
  if (error) return { error: "not_found" };
  if (!isRecord(data)) return { error: "not_found" };
  if (data.allowed === false) {
    const club = parseClub(data.club);
    if (!club) return { error: "not_found" };
    return { allowed: false, reason: String(data.reason ?? "SHARE_DISABLED"), club };
  }
  const club = parseClub(data.club);
  const m = data.match;
  if (!club || !isRecord(m) || typeof m.id !== "string") return { error: "not_found" };
  const sets = Array.isArray(m.sets)
    ? m.sets
        .filter(isRecord)
        .map((s) => ({
          set_no: Number(s.set_no),
          side1: Number(s.side1),
          side2: Number(s.side2),
        }))
    : [];
  return {
    allowed: true,
    club,
    match: {
      id: m.id,
      sport: asSport(m.sport),
      played_at: String(m.played_at ?? ""),
      status: String(m.status ?? "pending"),
      sets,
    },
  };
}

export async function fetchBylawPreview(
  clubId: string,
  article?: string | null,
): Promise<BylawPreview | PreviewError> {
  const client = getAnonClient();
  if (!client) return { error: "unavailable" };
  const { data, error } = await client.rpc("preview_bylaw", {
    p_club_id: clubId,
    p_article: article ?? null,
  });
  if (error) return { error: "not_found" };
  if (!isRecord(data)) return { error: "not_found" };
  if (data.allowed === false) {
    const club = parseClub(data.club);
    if (!club) return { error: "not_found" };
    return { allowed: false, reason: String(data.reason ?? "SHARE_DISABLED"), club };
  }
  const club = parseClub(data.club);
  if (!club) return { error: "not_found" };
  const art = isRecord(data.article)
    ? {
        ref: String(data.article.ref ?? ""),
        title: typeof data.article.title === "string" ? data.article.title : null,
        body: typeof data.article.body === "string" ? data.article.body : null,
      }
    : null;
  return {
    allowed: true,
    club,
    article: art && art.ref ? art : null,
    content_available: Boolean(data.content_available),
  };
}
