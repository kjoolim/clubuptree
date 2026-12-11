import type { NextConfig } from "next";

/** T-080 / FR-W01 — 소개·정책 정적 사이트. 초대·공유 착지는 T-081. */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 정적 export는 OG·sitemap 동적 생성이 어려워 App Router SSG 유지 (Vercel)
  poweredByHeader: false,
  // 루트 eslint flat config 사용 — next lint 플러그인 미연동
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
