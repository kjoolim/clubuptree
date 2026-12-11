import type { Metadata } from "next";
import { PolicyPage } from "@/components/PolicyPage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

const locale = "ko" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "support");
}

/** WEB-09 고객지원 */
export default function SupportPage() {
  return <PolicyPage locale={locale} messages={getMessages(locale)} kind="support" />;
}
