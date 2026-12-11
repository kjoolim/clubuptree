import type { NextConfig } from "next";

/** T-080·T-081 / FR-W01·W02·W03·W05 — 소개·정책 + 초대·공유 착지·OG. */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 정적 export는 OG·sitemap 동적 생성이 어려워 App Router SSG 유지 (Vercel)
  poweredByHeader: false,
  // 루트 eslint flat config 사용 — next lint 플러그인 미연동
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
