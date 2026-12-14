import { ImageResponse } from "next/og";

export const alt = "ClubUpTree — 단톡방 대신, 기록이 쌓이는 동호회";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** 기본 OG 이미지 (감사 §4.5) — 토큰 색 근사 */
export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 72,
          background: "#f7f5f0",
          color: "#16211c",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginBottom: 28,
            fontSize: 36,
            fontWeight: 800,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: "#1f5c45",
              display: "flex",
            }}
          />
          <span>ClubUpTree</span>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 64,
            fontWeight: 800,
            lineHeight: 1.15,
            letterSpacing: -1.5,
          }}
        >
          <span>단톡방 대신,</span>
          <span>
            기록이 쌓이는 <span style={{ color: "#1f5c45" }}>동호회</span>
          </span>
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 28,
            fontSize: 28,
            color: "#5f675f",
            maxWidth: 820,
          }}
        >
          골프 · 족구 · 배드민턴 일정, 조편성, 기록, 랭킹, 회비까지 한곳에
        </div>
      </div>
    ),
    { ...size },
  );
}
