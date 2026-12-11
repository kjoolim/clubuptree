"use client";

import { FormEvent, useMemo, useState } from "react";
import type { Messages } from "@/lib/i18n";
import { appInviteUrl } from "@/lib/site";
import styles from "./landing.module.css";

type Props = {
  messages: Messages;
};

/** 랜딩 → 웹앱 초대 화면 (감사 4.3-3, T-080a intent는 후속) */
export function InviteCodeForm({ messages }: Props) {
  const i = messages.invite;
  const [code, setCode] = useState("");
  const cleaned = useMemo(() => code.replace(/[^A-Za-z0-9]/g, "").slice(0, 6), [code]);
  const canSubmit = cleaned.length >= 4;
  const target = canSubmit ? appInviteUrl(cleaned) : undefined;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    window.location.assign(target);
  }

  return (
    <section id="invite" className={styles.inviteSection} aria-labelledby="invite-title">
      <div className={styles.inviteCard}>
        <h2 id="invite-title" className={styles.inviteTitle}>
          {i.title}
        </h2>
        <p className={`muted ${styles.inviteLead}`}>{i.lead}</p>
        <form className={styles.inviteForm} onSubmit={onSubmit}>
          <label className={styles.inviteLabel} htmlFor="invite-code">
            {i.label}
          </label>
          <div className={styles.inviteRow}>
            <input
              id="invite-code"
              name="code"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={8}
              placeholder={i.placeholder}
              value={code}
              onChange={(ev) => setCode(ev.target.value.toUpperCase())}
              className={styles.inviteInput}
              aria-describedby="invite-hint"
            />
            {target ? (
              <a href={target} className="btn btn-primary">
                {i.submit}
              </a>
            ) : (
              <button type="submit" className="btn btn-primary" disabled>
                {i.submit}
              </button>
            )}
          </div>
          <p id="invite-hint" className={`muted ${styles.inviteHint}`}>
            {i.hint}
          </p>
        </form>
      </div>
    </section>
  );
}
