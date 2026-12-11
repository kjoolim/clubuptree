import type { ReactNode } from "react";

/** 영어 구간 — 루트 html lang=ko 위에 콘텐츠 lang 지정 */
export default function EnLayout({ children }: { children: ReactNode }) {
  return <div lang="en">{children}</div>;
}
