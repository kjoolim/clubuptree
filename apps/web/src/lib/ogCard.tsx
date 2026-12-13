import { ImageResponse } from "next/og";

export const ogSize = { width: 1200, height: 630 };
export const ogContentType = "image/png";

type OgCardProps = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  footer?: string;
};

/** 공유·초대 OG 카드 (FR-W05 / WEB-05) — 토큰 색 근사 */
export function renderOgCard({ eyebrow, title, subtitle, footer }: OgCardProps) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          background: "#f7f5f0",
          color: "#16211c",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 28, fontWeight: 800 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#1f5c45",
              display: "flex",
            }}
          />
          <span>ClubUpTree</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", fontSize: 26, color: "#5f675f", fontWeight: 600 }}>{eyebrow}</div>
          <div
            style={{
              display: "flex",
              fontSize: 56,
              fontWeight: 800,
              lineHeight: 1.15,
              letterSpacing: -1,
              maxWidth: 1000,
            }}
          >
            {title}
          </div>
          {subtitle ? (
            <div style={{ display: "flex", fontSize: 28, color: "#5f675f", maxWidth: 900 }}>{subtitle}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#1f5c45", fontWeight: 700 }}>
          {footer ?? "기록이 쌓이는 동호회"}
        </div>
      </div>
    ),
    { ...ogSize },
  );
}
