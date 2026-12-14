import { getMessages } from "@/lib/i18n";
import { renderOgCard } from "@/lib/ogCard";
import { fetchInvitePreview } from "@/lib/preview";

export const runtime = "edge";

type Props = { params: Promise<{ code: string }> };

/** FR-W05 / WEB-05 — `/og/invite/[code]` */
export async function GET(_req: Request, { params }: Props) {
  const { code } = await params;
  const messages = getMessages("ko");
  const preview = await fetchInvitePreview(code);
  if ("error" in preview) {
    return renderOgCard({
      eyebrow: messages.landingInvite.invalidTitle,
      title: "ClubUpTree",
      subtitle: messages.landingInvite.invalidBody,
    });
  }
  const sport =
    preview.club.sport === "golf"
      ? messages.landingInvite.sportGolf
      : preview.club.sport === "badminton"
        ? messages.landingInvite.sportBadminton
        : messages.landingInvite.sportJokgu;
  return renderOgCard({
    eyebrow: `${sport} · ${messages.landingInvite.members.replace("{{count}}", String(preview.member_count))}`,
    title: preview.club.name,
    subtitle: messages.landingInvite.invited,
    footer: messages.landingInvite.benefit.slice(0, 40),
  });
}
