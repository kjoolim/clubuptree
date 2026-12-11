"use client";

import { useEffect, useState } from "react";
import { isKakaoInApp, kakaoOpenExternalUrl } from "@/lib/browser";
import styles from "./invite.module.css";

type Props = {
  message: string;
  actionLabel: string;
};

/** 카톡 인앱에서만 보이는 외부 브라우저 안내 (WEB-02) */
export function KakaoInAppBanner({ message, actionLabel }: Props) {
  const [show, setShow] = useState(false);
  const [href, setHref] = useState("#");

  useEffect(() => {
    const ua = navigator.userAgent;
    if (!isKakaoInApp(ua)) return;
    setShow(true);
    setHref(kakaoOpenExternalUrl(window.location.href));
  }, []);

  if (!show) return null;

  return (
    <div className={styles.kakaoBanner} role="status">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </svg>
      <span className={styles.kakaoBannerText}>{message}</span>
      <a className={styles.kakaoBannerLink} href={href}>
        {actionLabel}
      </a>
    </div>
  );
}
