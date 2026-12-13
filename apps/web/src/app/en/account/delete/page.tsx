import type { Metadata } from "next";
import { AccountDeletePage } from "@/components/AccountDeletePage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

const locale = "en" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "accountDelete");
}

export default function EnAccountDeleteRoute() {
  return <AccountDeletePage locale={locale} messages={getMessages(locale)} />;
}
