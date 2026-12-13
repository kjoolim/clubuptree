"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { completeKakaoLogin } from "@/lib/kakaoAuth";
import type { Messages } from "@/lib/i18n";
import { localePath, type Locale } from "@/lib/site";
import styles from "./account-delete.module.css";

type Props = {
  locale: Locale;
  messages: Messages;
  code?: string;
  state?: string;
  error?: string;
};

/** 카카오 OIDC 콜백 → `/account/delete` (WEB-08, 03 §5.1) */
export function KakaoAuthCallback({ locale, messages, code, state, error }: Props) {
  const router = useRouter();
  const copy = messages.accountDelete;
  const [message, setMessage] = useState(copy.loading);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await completeKakaoLogin({ code, state, error });
      if (cancelled) return;
      if (result.ok) {
        router.replace(result.returnTo || localePath(locale, "/account/delete"));
        return;
      }
      setMessage(
        result.code === "KAKAO_CANCELLED" ? copy.kakaoCancelled : copy.loginError,
      );
      window.setTimeout(() => {
        router.replace(localePath(locale, "/account/delete"));
      }, 1600);
    })();
    return () => {
      cancelled = true;
    };
  }, [code, state, error, locale, router, copy.loading, copy.kakaoCancelled, copy.loginError]);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{copy.h1}</h1>
      <p className={styles.muted} role="status">
        {message}
      </p>
    </main>
  );
}
