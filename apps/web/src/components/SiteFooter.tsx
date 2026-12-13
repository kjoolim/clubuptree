import Link from "next/link";
import type { Messages } from "@/lib/i18n";
import { localePath, type Locale } from "@/lib/site";
import styles from "./site.module.css";

type Props = {
  locale: Locale;
  messages: Messages;
};

/** WEB-01 푸터 — 약관·개인정보·문의 (FR-W07·W09) */
export function SiteFooter({ locale, messages }: Props) {
  const f = messages.footer;
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <b className={styles.footerBrand}>ClubUpTree</b>
        <Link href={localePath(locale, "/terms")}>{f.terms}</Link>
        <Link href={localePath(locale, "/privacy")} className={styles.footerPrivacy}>
          {f.privacy}
        </Link>
        <Link href={localePath(locale, "/support")}>{f.support}</Link>
        <Link href={localePath(locale, "/account/delete")}>{f.accountDelete}</Link>
        <span className={styles.footerOperator}>{f.operator}</span>
      </div>
    </footer>
  );
}
