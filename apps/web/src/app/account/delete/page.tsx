import type { Metadata } from "next";
import { AccountDeletePage } from "@/components/AccountDeletePage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata } from "@/lib/seo";

const locale = "ko" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "accountDelete");
}

/** WEB-08 계정 삭제 요청 (FR-W08, NFR-04, T-083) */
export default function AccountDeleteRoute() {
  return <AccountDeletePage locale={locale} messages={getMessages(locale)} />;
}
