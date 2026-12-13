import type { Metadata } from "next";
import { ShareLanding } from "@/components/ShareLanding";
import { getMessages, t } from "@/lib/i18n";
import { fetchBylawPreview } from "@/lib/preview";
import { appBylawUrl, siteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ clubId: string }>;
  searchParams: Promise<{ a?: string; article?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { clubId } = await params;
  const q = await searchParams;
  const article = q.a ?? q.article ?? null;
  const messages = getMessages("ko");
  const preview = await fetchBylawPreview(clubId, article);
  const title =
    "error" in preview || !preview.allowed
      ? messages.meta.bylawTitle
      : `${preview.club.name} · ${messages.shareLanding.bylawLabel}`;
  const ogPath = article
    ? `/og/bylaw/${encodeURIComponent(clubId)}?a=${encodeURIComponent(article)}`
    : `/og/bylaw/${encodeURIComponent(clubId)}`;
  return {
    title,
    description: messages.meta.bylawDescription,
    openGraph: {
      title,
      description: messages.meta.bylawDescription,
      url: `${siteConfig.siteUrl}/b/${clubId}`,
      images: [{ url: `${siteConfig.siteUrl}${ogPath}`, width: 1200, height: 630 }],
    },
  };
}

/** WEB-03 / FR-W03 — `/b/[clubId]` (#조는 클라이언트; `?a=`로 OG·SSR 지원) */
export default async function BylawSharePage({ params, searchParams }: Props) {
  const { clubId } = await params;
  const q = await searchParams;
  const article = q.a ?? q.article ?? null;
  const messages = getMessages("ko");
  const preview = await fetchBylawPreview(clubId, article);
  const openHref = appBylawUrl(clubId, article);

  if ("error" in preview) {
    return (
      <ShareLanding
        locale="ko"
        messages={messages}
        state={preview.error === "unavailable" ? "unavailable" : "not_found"}
        kindLabel={messages.shareLanding.bylawLabel}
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
        kindLabel={messages.shareLanding.bylawLabel}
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
      kindLabel={messages.shareLanding.bylawLabel}
      clubName={preview.club.name}
      clubSport={preview.club.sport}
      memberCount={preview.club.member_count}
      title={
        preview.article
          ? t(messages, "shareLanding.bylawArticle", { ref: preview.article.ref })
          : messages.shareLanding.bylawLabel
      }
      subtitle={preview.content_available ? preview.article?.title ?? undefined : undefined}
      lines={
        preview.content_available && preview.article?.body
          ? preview.article.body.split("\n").slice(0, 6)
          : undefined
      }
      hint={messages.shareLanding.bylawHint}
      openHref={openHref}
    />
  );
}
