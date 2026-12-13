import type { Metadata } from "next";
import type { ReactNode } from "react";
import { siteConfig } from "@/lib/site";
import "@/styles/global.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.siteUrl),
  title: {
    default: siteConfig.name,
    template: `%s · ${siteConfig.name}`,
  },
  applicationName: siteConfig.name,
  // 파일럿 라이트 고정 (06_DESIGN_SYSTEM §5)
  themeColor: "#f7f5f0",
  other: {
    "color-scheme": "light",
  },
};

/** 루트 레이아웃 — 언어는 페이지에서 지정 (T-080 / FR-W01) */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" style={{ colorScheme: "light" }}>
      <head>
        <meta name="color-scheme" content="light" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
          crossOrigin="anonymous"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
