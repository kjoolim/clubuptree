import type { MetadataRoute } from "next";
import { localePath, siteConfig } from "@/lib/site";

/** 감사 §4.5 sitemap.xml */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/terms", "/privacy", "/support", "/account/delete"] as const;
  const locales = ["ko", "en"] as const;
  const now = new Date("2026-12-01T00:00:00.000Z");

  return locales.flatMap((locale) =>
    pages.map((path) => {
      const loc = localePath(locale, path);
      return {
        url: `${siteConfig.siteUrl}${loc === "/" ? "" : loc}`,
        lastModified: now,
        changeFrequency: path === "/" ? "weekly" : "monthly",
        priority: path === "/" ? 1 : 0.6,
        alternates: {
          languages: {
            ko: `${siteConfig.siteUrl}${localePath("ko", path) === "/" ? "" : localePath("ko", path)}`,
            en: `${siteConfig.siteUrl}${localePath("en", path)}`,
          },
        },
      };
    }),
  );
}
