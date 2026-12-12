import type { Metadata } from "next";
import { ShareLanding, formatShareWhen } from "@/components/ShareLanding";
import { getMessages } from "@/lib/i18n";
import { fetchEventPreview } from "@/lib/preview";
import { appEventUrl, siteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const messages = getMessages("ko");
  const preview = await fetchEventPreview(id);
  const title =
    "error" in preview || !preview.allowed
      ? messages.meta.eventTitle
      : `${preview.event.title} · ${preview.club.name}`;
  const og = `${siteConfig.siteUrl}/og/event/${encodeURIComponent(id)}`;
  return {
    title,
    description: messages.meta.eventDescription,
    openGraph: {
      title,
      description: messages.meta.eventDescription,
      url: `${siteConfig.siteUrl}/e/${id}`,
      images: [{ url: og, width: 1200, height: 630 }],
    },
  };
}

/** WEB-03 / FR-W03 — `/e/[id]` */
export default async function EventSharePage({ params }: Props) {
  const { id } = await params;
  const messages = getMessages("ko");
  const preview = await fetchEventPreview(id);
  const openHref = appEventUrl(id);

  if ("error" in preview) {
    return (
      <ShareLanding
        locale="ko"
        messages={messages}
        state={preview.error === "unavailable" ? "unavailable" : "not_found"}
        kindLabel={messages.shareLanding.eventLabel}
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
        kindLabel={messages.shareLanding.eventLabel}
        clubName={preview.club.name}
        clubSport={preview.club.sport}
        openHref={openHref}
      />
    );
  }

  return (
    <ShareLanding
      locale="ko"
      messages={messages}
      state="ok"
      kindLabel={
        preview.event.cancelled
          ? messages.shareLanding.cancelled
          : messages.shareLanding.eventLabel
      }
      clubName={preview.club.name}
      clubSport={preview.club.sport}
      memberCount={preview.club.member_count}
      title={preview.event.title}
      subtitle={formatShareWhen(
        preview.event.starts_at,
        "ko",
        preview.event.place_name,
        messages.shareLanding.placeFallback,
      )}
      openHref={openHref}
    />
  );
}
