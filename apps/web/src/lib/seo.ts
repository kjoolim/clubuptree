import type { Metadata } from "next";
import type { Messages } from "./i18n";
import { localePath, siteConfig, type Locale } from "./site";

type PageKey = "landing" | "terms" | "privacy" | "support" | "accountDelete";

const titleKey: Record<PageKey, keyof Messages["meta"]> = {
  landing: "landingTitle",
  terms: "termsTitle",
  privacy: "privacyTitle",
  support: "supportTitle",
  accountDelete: "accountDeleteTitle",
};

const descKey: Record<PageKey, keyof Messages["meta"]> = {
  landing: "landingDescription",
  terms: "termsDescription",
  privacy: "privacyDescription",
  support: "supportDescription",
  accountDelete: "accountDeleteDescription",
};

const pathFor: Record<PageKey, string> = {
  landing: "/",
  terms: "/terms",
  privacy: "/privacy",
  support: "/support",
  accountDelete: "/account/delete",
};

export function buildMetadata(
  locale: Locale,
  messages: Messages,
  page: PageKey,
): Metadata {
  const title = messages.meta[titleKey[page]];
  const description = messages.meta[descKey[page]];
  const path = localePath(locale, pathFor[page]);
  const url = `${siteConfig.siteUrl}${path === "/" ? "" : path}`;
  const otherLocale: Locale = locale === "ko" ? "en" : "ko";
  const otherPath = localePath(otherLocale, pathFor[page]);

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: {
        ko: `${siteConfig.siteUrl}${localePath("ko", pathFor[page])}`,
        en: `${siteConfig.siteUrl}${otherLocale === "en" ? otherPath : localePath("en", pathFor[page])}`,
        "x-default": siteConfig.siteUrl,
      },
    },
    openGraph: {
      type: "website",
      locale: locale === "ko" ? "ko_KR" : "en_US",
      url,
      siteName: siteConfig.name,
      title,
      description,
      images: [
        {
          url: `${siteConfig.siteUrl}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: messages.meta.ogAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${siteConfig.siteUrl}/opengraph-image`],
    },
  };
}

/** SoftwareApplication + FAQPage 구조화 데이터 (감사 §4.5) */
export function landingJsonLd(messages: Messages, locale: Locale) {
  const faq = [
    [messages.faq.q1, messages.faq.a1],
    [messages.faq.q2, messages.faq.a2],
    [messages.faq.q3, messages.faq.a3],
    [messages.faq.q4, messages.faq.a4],
  ];
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: siteConfig.name,
      applicationCategory: "SportsApplication",
      operatingSystem: "Web",
      description: messages.meta.landingDescription,
      url: siteConfig.siteUrl,
      inLanguage: locale,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "KRW",
        description: messages.faq.a3,
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map(([q, a]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    },
  ];
}
