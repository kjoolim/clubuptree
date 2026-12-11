import type { Metadata } from "next";
import { PolicyPage } from "@/components/PolicyPage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

const locale = "ko" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "terms");
}

/** WEB-07 이용약관 */
export default function TermsPage() {
  return <PolicyPage locale={locale} messages={getMessages(locale)} kind="terms" />;
}
