import type { Metadata } from "next";
import { LandingPage } from "@/components/LandingPage";
import { getMessages } from "@/lib/i18n";
import { buildMetadata, landingJsonLd } from "@/lib/seo";

const locale = "ko" as const;

export function generateMetadata(): Metadata {
  return buildMetadata(locale, getMessages(locale), "landing");
}

/** WEB-01 한국어 랜딩 `/` */
export default function HomePage() {
  const messages = getMessages(locale);
  const jsonLd = landingJsonLd(messages, locale);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <LandingPage locale={locale} messages={messages} />
    </>
  );
}
