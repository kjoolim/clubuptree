import { getMessages } from "@/lib/i18n";
import { renderOgCard } from "@/lib/ogCard";
import { fetchBylawPreview } from "@/lib/preview";

export const runtime = "edge";

type Props = {
  params: Promise<{ clubId: string }>;
};

/** FR-W05 — `/og/bylaw/[clubId]` */
export async function GET(req: Request, { params }: Props) {
  const { clubId } = await params;
  const article = new URL(req.url).searchParams.get("a");
  const messages = getMessages("ko");
  const preview = await fetchBylawPreview(clubId, article);
  if ("error" in preview || !preview.allowed) {
    return renderOgCard({
      eyebrow: messages.shareLanding.bylawLabel,
      title: messages.shareLanding.deniedTitle,
    });
  }
  return renderOgCard({
    eyebrow: preview.club.name,
    title: article
      ? messages.shareLanding.bylawArticle.replace("{{ref}}", article)
      : messages.shareLanding.bylawLabel,
    subtitle: messages.shareLanding.bylawHint,
  });
}
