import { getMessages } from "@/lib/i18n";
import { formatDateTime } from "@/lib/format";
import { renderOgCard } from "@/lib/ogCard";
import { fetchEventPreview } from "@/lib/preview";

export const runtime = "edge";

type Props = { params: Promise<{ id: string }> };

/** FR-W05 — `/og/event/[id]` (API 3.10 share-card type=event 대응) */
export async function GET(_req: Request, { params }: Props) {
  const { id } = await params;
  const messages = getMessages("ko");
  const preview = await fetchEventPreview(id);
  if ("error" in preview || !preview.allowed) {
    return renderOgCard({
      eyebrow: messages.shareLanding.eventLabel,
      title: messages.shareLanding.deniedTitle,
      subtitle: "error" in preview ? messages.shareLanding.notFoundBody : messages.shareLanding.deniedBody,
    });
  }
  return renderOgCard({
    eyebrow: preview.club.name,
    title: preview.event.title,
    subtitle: formatDateTime(preview.event.starts_at, "ko"),
    footer: preview.event.place_name ?? messages.shareLanding.placeFallback,
  });
}
