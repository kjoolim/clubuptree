import type { Metadata } from "next";
import { PolicyPage } from "@/components/PolicyPage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

const locale = "en" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "privacy");
}

export default function EnPrivacyPage() {
  return <PolicyPage locale={locale} messages={getMessages(locale)} kind="privacy" />;
}
