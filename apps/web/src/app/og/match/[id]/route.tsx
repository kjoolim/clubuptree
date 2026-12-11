import { getMessages } from "@/lib/i18n";
import { formatDateTime } from "@/lib/format";
import { renderOgCard } from "@/lib/ogCard";
import { fetchMatchPreview } from "@/lib/preview";

export const runtime = "edge";

type Props = { params: Promise<{ id: string }> };

/** FR-W05 — `/og/match/[id]` */
export async function GET(_req: Request, { params }: Props) {
  const { id } = await params;
  const messages = getMessages("ko");
  const preview = await fetchMatchPreview(id);
  if ("error" in preview || !preview.allowed) {
    return renderOgCard({
      eyebrow: messages.shareLanding.matchLabel,
      title: messages.shareLanding.deniedTitle,
    });
  }
  const score =
    preview.match.sets.length > 0
      ? preview.match.sets.map((s) => `${s.side1}:${s.side2}`).join(" · ")
      : formatDateTime(preview.match.played_at, "ko");
  return renderOgCard({
    eyebrow: preview.club.name,
    title: messages.shareLanding.matchLabel,
    subtitle: score,
  });
}
