import type { Metadata } from "next";
import { InviteLanding } from "@/components/InviteLanding";
import { getMessages } from "@/lib/i18n";
import { fetchInvitePreview } from "@/lib/preview";
import { siteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const messages = getMessages("en");
  const preview = await fetchInvitePreview(code);
  const title =
    "error" in preview
      ? messages.meta.inviteTitle
      : `${preview.club.name} · ${messages.meta.inviteTitle}`;
  const description = messages.meta.inviteDescription;
  const og = `${siteConfig.siteUrl}/og/invite/${encodeURIComponent(code)}`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `${siteConfig.siteUrl}/en/i/${encodeURIComponent(code)}`,
      images: [{ url: og, width: 1200, height: 630, alt: messages.meta.inviteOgAlt }],
    },
    twitter: { card: "summary_large_image", title, description, images: [og] },
  };
}

export default async function InvitePageEn({ params }: Props) {
  const { code } = await params;
  const messages = getMessages("en");
  const result = await fetchInvitePreview(code);
  return <InviteLanding locale="en" messages={messages} result={result} />;
}
