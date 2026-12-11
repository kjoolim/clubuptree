import type { Metadata } from "next";
import { PolicyPage } from "@/components/PolicyPage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

const locale = "ko" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "privacy");
}

/** WEB-07 개인정보처리방침 */
export default function PrivacyPage() {
  return <PolicyPage locale={locale} messages={getMessages(locale)} kind="privacy" />;
}
