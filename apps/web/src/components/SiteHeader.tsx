import Link from "next/link";
import type { Messages } from "@/lib/i18n";
import { localePath, type Locale, appLoginUrl } from "@/lib/site";
import { LogoMark } from "./LogoMark";
import styles from "./site.module.css";

type Props = {
  locale: Locale;
  messages: Messages;
};

/** WEB-01 상단 내비 — 목업 Landing 헤더 (FR-W01) */
export function SiteHeader({ locale, messages }: Props) {
  const n = messages.nav;
  const home = localePath(locale, "/");
  const otherLocale: Locale = locale === "ko" ? "en" : "ko";
  const otherHref = localePath(otherLocale, "/");
  const otherLabel = locale === "ko" ? n.langEn : n.langKo;

  return (
    <header className={styles.header}>
      <nav aria-label={n.main} className={styles.nav}>
        <Link href={home} className={styles.brand}>
          <LogoMark />
          <span>ClubUpTree</span>
        </Link>
        <div className={styles.navLinks}>
          <a href={`${home === "/" ? "" : home}#features`}>{n.features}</a>
          <a href={`${home === "/" ? "" : home}#how`}>{n.how}</a>
          <a href={`${home === "/" ? "" : home}#faq`}>{n.faq}</a>
        </div>
        <div className={styles.navActions}>
          <Link href={otherHref} className={styles.langLink} hrefLang={otherLocale}>
            {otherLabel}
          </Link>
          <a href={appLoginUrl()} className={styles.loginLink}>
            {n.login}
          </a>
          <a href={appLoginUrl("create-club")} className="btn btn-primary btn-sm">
            {n.start}
          </a>
        </div>
      </nav>
    </header>
  );
}
