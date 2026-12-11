import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { EmptyState } from "../../../ui/EmptyState";
import { MenuRow, MenuSection } from "../../../ui/MenuList";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../clubStore";
import {
  getTermSummary,
  listTerms,
  listTitles,
  type ClubTerm,
  type TermSummary,
} from "../termsApi";
import {
  activeTitles,
  initialTerm,
  termPeriod,
  termStatusLabel,
  type Translate,
} from "../termView";

/** SCR-433 운영진 임기·역대 운영진 (FR-A23·A25, T-120). 임기 고르기 → 그 임기 운영진·기록 요약 */
export function TermsScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const tr: Translate = (k, o) => t(k, o ?? {});
  const club = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = club?.id ?? null;
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [terms, setTerms] = useState<ClubTerm[] | null>(null);
  const [titleCount, setTitleCount] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [summary, setSummary] = useState<TermSummary | null>(null);
  const [error, setError] = useState(false);
  const selectedRef = useRef<string | null>(null);

  const loadSummary = useCallback(
    async (termId: string) => {
      if (!clubId) return;
      selectedRef.current = termId;
      setSelected(termId);
      setSummary(null);
      try {
        setSummary(await getTermSummary(clubId, termId));
      } catch {
        setError(true);
      }
    },
    [clubId],
  );

  const load = useCallback(async () => {
    if (!clubId) return;
    setError(false);
    try {
      const [list, titles] = await Promise.all([listTerms(clubId), listTitles(clubId)]);
      setTerms(list);
      setTitleCount(activeTitles(titles).length);
      // 고친 뒤 돌아오면 고르던 임기를 다시 읽는다
      const keep = list.find((x) => x.id === selectedRef.current) ?? initialTerm(list);
      if (keep) await loadSummary(keep.id);
    } catch {
      setError(true);
    }
  }, [clubId, loadSummary]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const term = terms?.find((x) => x.id === selected) ?? null;
  const won = (amount: number) =>
    t("terms.won", { amount: new Intl.NumberFormat(i18n.language).format(amount) });

  return (
    <ScrollScreen
      title={t("terms.title")}
      backLabel={t("terms.back")}
      fallbackHref={"/club/settings" as Href}
    >
      {error ? (
        <>
          <Banner tone="danger" message={t("terms.error")} />
          <Button label={t("terms.retry")} variant="secondary" onPress={() => void load()} />
        </>
      ) : null}
      {!terms && !error ? <Skeleton height={theme.size.touchMin * 4} /> : null}
      {terms && terms.length === 0 ? (
        isAdmin ? (
          <EmptyState
            message={t("terms.empty")}
            actionLabel={t("terms.newTerm")}
            onAction={() => router.push("/club/term-edit")}
          />
        ) : (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("terms.empty")}
          </Text>
        )
      ) : null}

      {terms && terms.length > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text
            accessibilityRole="header"
            style={{ ...theme.text.label, color: theme.colors.inkMuted }}
          >
            {t("terms.pick")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {terms.map((x) => (
              <Chip
                key={x.id}
                label={x.name}
                accessibilityLabel={t("terms.chip", {
                  name: x.name,
                  status: termStatusLabel(x, tr),
                })}
                selected={x.id === selected}
                onPress={() => void loadSummary(x.id)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {term ? (
        <View style={{ gap: theme.space[1] }}>
          <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
            {term.name}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {[termStatusLabel(term, tr), termPeriod(term, tr)].join(" · ")}
          </Text>
        </View>
      ) : null}

      {term && !summary && !error ? <Skeleton height={theme.size.touchMin * 3} /> : null}
      {summary ? (
        <>
          <MenuSection title={t("terms.officers")}>
            {summary.officers.length === 0 ? (
              <MenuRow title={t("terms.noOfficers")} muted chevron={false} last />
            ) : (
              summary.officers.map((o, i) => (
                <MenuRow
                  key={o.user_id}
                  title={o.title}
                  value={o.name}
                  chevron={false}
                  last={i === summary.officers.length - 1}
                />
              ))
            )}
          </MenuSection>

          <MenuSection title={t("terms.record")}>
            <MenuRow
              title={t("terms.matches")}
              value={t("terms.matchesValue", { count: summary.matches })}
              chevron={false}
            />
            <MenuRow
              title={t("terms.events")}
              value={t("terms.eventsValue", { count: summary.events })}
              chevron={false}
            />
            <MenuRow
              title={t("terms.tournaments")}
              value={t("terms.tournamentsValue", { count: summary.tournaments })}
              chevron={false}
            />
            <MenuRow
              title={t("terms.awards")}
              value={t("terms.awardsValue", { count: summary.awards.length })}
              chevron={false}
            />
            <MenuRow
              title={t("terms.sponsorship")}
              value={won(summary.sponsorship_total)}
              chevron={false}
              last={summary.dues_total == null}
            />
            {summary.dues_total != null ? (
              <MenuRow
                title={t("terms.dues")}
                badge={t("terms.adminOnly")}
                value={won(summary.dues_total)}
                chevron={false}
                last
              />
            ) : null}
          </MenuSection>
        </>
      ) : null}

      {isAdmin && terms ? (
        <MenuSection title={t("club.settings.groups.operation")}>
          {term && term.status !== "closed" ? (
            <MenuRow
              title={t("terms.edit")}
              onPress={() => router.push(`/club/term-edit?id=${term.id}` as Href)}
            />
          ) : null}
          <MenuRow title={t("terms.newTerm")} onPress={() => router.push("/club/term-edit")} />
          <MenuRow
            title={t("terms.titles")}
            value={titleCount == null ? undefined : t("terms.titlesValue", { count: titleCount })}
            onPress={() => router.push("/club/titles")}
            last
          />
        </MenuSection>
      ) : null}

      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t("terms.footer")}
      </Text>
    </ScrollScreen>
  );
}
