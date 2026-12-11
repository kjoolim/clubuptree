import type { Metadata } from "next";
import { ShareLanding } from "@/components/ShareLanding";
import { formatDateTime } from "@/lib/format";
import { getMessages, t } from "@/lib/i18n";
import { fetchMatchPreview } from "@/lib/preview";
import { appMatchUrl, siteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

function statusLabel(messages: ReturnType<typeof getMessages>, status: string) {
  if (status === "confirmed") return messages.shareLanding.matchConfirmed;
  if (status === "pending") return messages.shareLanding.matchPending;
  return messages.shareLanding.matchOther;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const messages = getMessages("ko");
  const preview = await fetchMatchPreview(id);
  const title =
    "error" in preview || !preview.allowed
      ? messages.meta.matchTitle
      : `${preview.club.name} · ${messages.shareLanding.matchLabel}`;
  const og = `${siteConfig.siteUrl}/og/match/${encodeURIComponent(id)}`;
  return {
    title,
    description: messages.meta.matchDescription,
    openGraph: {
      title,
      description: messages.meta.matchDescription,
      url: `${siteConfig.siteUrl}/m/${id}`,
      images: [{ url: og, width: 1200, height: 630 }],
    },
  };
}

/** WEB-03 / FR-W03 — `/m/[id]` */
export default async function MatchSharePage({ params }: Props) {
  const { id } = await params;
  const messages = getMessages("ko");
  const preview = await fetchMatchPreview(id);
  const openHref = appMatchUrl(id);

  if ("error" in preview) {
    return (
      <ShareLanding
        locale="ko"
        messages={messages}
        state={preview.error === "unavailable" ? "unavailable" : "not_found"}
        kindLabel={messages.shareLanding.matchLabel}
        openHref={openHref}
      />
    );
  }
  if (!preview.allowed) {
    return (
      <ShareLanding
        locale="ko"
        messages={messages}
        state="denied"
        kindLabel={messages.shareLanding.matchLabel}
        clubName={preview.club.name}
        clubSport={preview.club.sport}
        openHref={openHref}
      />
    );
  }

  const lines = preview.match.sets.map((s) =>
    t(messages, "shareLanding.setScore", { n: s.set_no, a: s.side1, b: s.side2 }),
  );

  return (
    <ShareLanding
      locale="ko"
      messages={messages}
      state="ok"
      kindLabel={messages.shareLanding.matchLabel}
      clubName={preview.club.name}
      clubSport={preview.club.sport}
      memberCount={preview.club.member_count}
      title={statusLabel(messages, preview.match.status)}
      subtitle={formatDateTime(preview.match.played_at, "ko")}
      lines={lines}
      openHref={openHref}
    />
  );
}
