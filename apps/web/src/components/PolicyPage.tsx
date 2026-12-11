import Link from "next/link";
import type { Messages } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { localePath, siteConfig, type Locale } from "@/lib/site";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import styles from "./policy.module.css";

type Kind = "terms" | "privacy" | "support";

type Props = {
  locale: Locale;
  messages: Messages;
  kind: Kind;
};

const POLICY_SECTIONS = [
  ["s1Title", "s1Body"],
  ["s2Title", "s2Body"],
  ["s3Title", "s3Body"],
  ["s4Title", "s4Body"],
  ["s5Title", "s5Body"],
  ["s6Title", "s6Body"],
] as const;

const SUPPORT_FAQS = [
  ["q1", "a1"],
  ["q2", "a2"],
  ["q3", "a3"],
  ["q4", "a4"],
  ["q5", "a5"],
  ["q6", "a6"],
] as const;

/** WEB-07·WEB-09 정책·지원 (FR-W07, FR-W09) */
export function PolicyPage({ locale, messages, kind }: Props) {
  return (
    <div className="site-shell">
      <SiteHeader locale={locale} messages={messages} />
      <main className={`site-main ${styles.page}`}>
        <p className={styles.meta}>
          <span>{t(messages, "policy.version", { version: siteConfig.policyVersion })}</span>
          <span>
            {t(messages, "policy.effective", { date: siteConfig.policyEffectiveDate })}
          </span>
        </p>

        {kind === "terms" ? <TermsBody messages={messages} /> : null}
        {kind === "privacy" ? <PrivacyBody messages={messages} /> : null}
        {kind === "support" ? <SupportBody messages={messages} /> : null}

        <Link href={localePath(locale, "/")} className={styles.back}>
          {messages.policy.backHome}
        </Link>
      </main>
      <SiteFooter locale={locale} messages={messages} />
    </div>
  );
}

function TermsBody({ messages }: { messages: Messages }) {
  const body = messages.terms;
  return (
    <>
      <h1 className={styles.title}>{body.h1}</h1>
      <p className={styles.intro}>{body.intro}</p>
      {POLICY_SECTIONS.map(([titleKey, bodyKey]) => (
        <section key={titleKey} className={styles.section}>
          <h2>{body[titleKey]}</h2>
          <p>{body[bodyKey]}</p>
        </section>
      ))}
    </>
  );
}

function PrivacyBody({ messages }: { messages: Messages }) {
  const body = messages.privacy;
  return (
    <>
      <h1 className={styles.title}>{body.h1}</h1>
      <p className={styles.intro}>{body.intro}</p>
      {POLICY_SECTIONS.map(([titleKey, bodyKey]) => (
        <section key={titleKey} className={styles.section}>
          <h2>{body[titleKey]}</h2>
          <p>{body[bodyKey]}</p>
        </section>
      ))}
    </>
  );
}

function SupportBody({ messages }: { messages: Messages }) {
  const body = messages.support;
  return (
    <>
      <h1 className={styles.title}>{body.h1}</h1>
      <p className={styles.intro}>{body.lead}</p>
      <div className={styles.contactCard}>
        <h2>{body.contactTitle}</h2>
        <p>{t(messages, "support.contactBody", { email: siteConfig.supportEmail })}</p>
      </div>
      <h2 className="section-title">{body.faqTitle}</h2>
      <div className={styles.faqList}>
        {SUPPORT_FAQS.map(([qk, ak]) => (
          <details key={qk} className={styles.faqItem}>
            <summary>{body[qk]}</summary>
            <p>{body[ak]}</p>
          </details>
        ))}
      </div>
    </>
  );
}
