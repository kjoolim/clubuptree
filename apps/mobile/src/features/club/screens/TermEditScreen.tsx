import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { LineIcon } from "../../../ui/LineIcon";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { deviceTimeZone, utcToZoned } from "../../../lib/datetime";
import { useClubStore } from "../clubStore";
import { listClubMembers } from "../membersApi";
import {
  createTerm,
  getTermSummary,
  listTerms,
  listTitles,
  setTermOfficers,
  updateTerm,
  type ClubTerm,
  type ClubTitle,
} from "../termsApi";
import { activeTitles, officersValid, presidentIsOwner, type OfficerDraft } from "../termView";

type Member = {
  user_id: string;
  name: string;
  role: "owner" | "admin" | "member";
  is_placeholder: boolean;
};

/** SCR-433 편집(운영진): 임기 이름·기간과 운영진 지정 (FR-A23, 05_API create_term·update_term·set_term_officers) */
export function TermEditScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const clubId = useClubStore((s) => s.activeClubId);
  const [term, setTerm] = useState<ClubTerm | null>(null);
  const [hasActive, setHasActive] = useState(false);
  const [titles, setTitles] = useState<ClubTitle[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [officers, setOfficers] = useState<OfficerDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** 시트: 누구를(member) → 어떤 직책(title). userId가 있으면 직책 고르기 단계 */
  const [sheet, setSheet] = useState<{ userId: string | null } | null>(null);

  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    void (async () => {
      try {
        const [terms, titleRows, memberRows] = await Promise.all([
          listTerms(clubId),
          listTitles(clubId),
          listClubMembers(clubId),
        ]);
        if (!alive) return;
        setTitles(activeTitles(titleRows));
        setMembers(
          memberRows.map((m) => ({
            user_id: m.user_id,
            name: m.name,
            role: m.role,
            is_placeholder: Boolean(m.is_placeholder),
          })),
        );
        setHasActive(terms.some((x) => x.status === "active"));
        const current = id ? (terms.find((x) => x.id === id) ?? null) : null;
        if (current) {
          setTerm(current);
          setName(current.name);
          setStartsOn(current.starts_on);
          setEndsOn(current.ends_on ?? "");
          const summary = await getTermSummary(clubId, current.id);
          if (!alive) return;
          setOfficers(
            summary.officers
              .filter(
                (o) => o.title_id && titleRows.some((x) => x.id === o.title_id && !x.archived_at),
              )
              .map((o) => ({ user_id: o.user_id, title_id: o.title_id as string })),
          );
        } else {
          setStartsOn(utcToZoned(new Date(), deviceTimeZone()).date);
        }
      } catch {
        if (alive) setError(t("terms.error"));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [clubId, id, t]);

  const status: ClubTerm["status"] = term?.status ?? (hasActive ? "planned" : "active");
  const memberName = (userId: string) => members.find((m) => m.user_id === userId)?.name ?? "";
  const titleName = (titleId: string) => titles.find((x) => x.id === titleId)?.name ?? "";
  const sorted = [...officers].sort(
    (a, b) =>
      (titles.find((x) => x.id === a.title_id)?.sort_order ?? 0) -
      (titles.find((x) => x.id === b.title_id)?.sort_order ?? 0),
  );

  function pickTitle(titleId: string) {
    const userId = sheet?.userId;
    if (!userId) return;
    setOfficers((list) => [
      ...list.filter((o) => o.user_id !== userId),
      { user_id: userId, title_id: titleId },
    ]);
    setSheet(null);
  }

  async function save() {
    if (!clubId) return;
    setError(null);
    if (!name.trim()) return setError(t("terms.form.nameError"));
    if (!startsOn || (endsOn && endsOn < startsOn)) return setError(t("terms.form.dateError"));
    if (!officersValid(officers, titles, status)) return setError(t("terms.form.ownerRequired"));
    const ownerUserIds = members.filter((m) => m.role === "owner").map((m) => m.user_id);
    if (!presidentIsOwner(officers, titles, status, ownerUserIds))
      return setError(t("terms.form.ownerMustBeCurrent"));
    setBusy(true);
    try {
      const input = { name: name.trim(), starts_on: startsOn, ends_on: endsOn || null };
      let termId = term?.id;
      if (termId) await updateTerm(termId, input);
      else termId = await createTerm(clubId, input);
      if (term || officers.length > 0) await setTermOfficers(termId, officers);
      if (router.canGoBack()) router.back();
      else router.replace("/club/terms");
    } catch {
      setError(t("terms.form.saveError"));
    } finally {
      setBusy(false);
    }
  }

  const label = { ...theme.text.label, color: theme.colors.ink } as const;
  const caption = { ...theme.text.caption, color: theme.colors.inkMuted } as const;
  const pickable = members.filter(
    (m) => !officers.some((o) => o.user_id === m.user_id) || m.user_id === sheet?.userId,
  );

  return (
    <ScrollScreen
      title={t(id ? "terms.form.titleEdit" : "terms.form.titleNew")}
      backLabel={t("terms.back")}
      fallbackHref={"/club/terms" as Href}
      footer={
        <BottomActionBar
          actions={[
            {
              label: t("terms.form.save"),
              disabled: busy || loading,
              onPress: () => void save(),
            },
          ]}
        />
      }
    >
      {error ? <Banner tone="danger" message={error} /> : null}
      {loading ? <Skeleton height={theme.size.touchMin * 4} /> : null}
      {!loading ? (
        <>
          <View style={{ gap: theme.space[1] }}>
            <Text style={label}>{t("terms.form.name")}</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              accessibilityLabel={t("terms.form.name")}
              placeholder={t("terms.form.namePlaceholder")}
              placeholderTextColor={theme.colors.lineStrong}
              maxLength={30}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.lineStrong,
                backgroundColor: theme.colors.surface,
                color: theme.colors.ink,
                fontFamily: fontFamily.regular,
                minHeight: theme.size.touchMin,
                borderRadius: theme.radius.md,
                paddingHorizontal: theme.space[3],
              }}
            />
          </View>
          <View style={{ flexDirection: "row", gap: theme.space[3] }}>
            <View style={{ flex: 1, gap: theme.space[1] }}>
              <Text style={label}>{t("terms.form.startsOn")}</Text>
              <DateField
                value={startsOn}
                onChange={setStartsOn}
                accessibilityLabel={t("terms.form.startsOn")}
              />
            </View>
            <View style={{ flex: 1, gap: theme.space[1] }}>
              <Text style={label}>{t("terms.form.endsOn")}</Text>
              <DateField
                value={endsOn}
                onChange={setEndsOn}
                accessibilityLabel={t("terms.form.endsOn")}
              />
            </View>
          </View>
          <Text style={caption}>{t("terms.form.endsOnHint")}</Text>

          <View style={{ gap: theme.space[2] }}>
            <Text accessibilityRole="header" style={label}>
              {t("terms.form.officers")}
            </Text>
            {sorted.length > 0 ? (
              <View
                style={{
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  paddingLeft: theme.space[4],
                }}
              >
                {sorted.map((o, i) => {
                  const who = memberName(o.user_id);
                  const title = titleName(o.title_id);
                  return (
                    <View
                      key={o.user_id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        minHeight: theme.size.touchMin + theme.space[1],
                        borderTopWidth: i === 0 ? 0 : 1,
                        borderTopColor: theme.colors.line,
                      }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("terms.form.change", { title, name: who })}
                        onPress={() => setSheet({ userId: o.user_id })}
                        style={{ flex: 1, flexDirection: "row", gap: theme.space[3] }}
                      >
                        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                          {title}
                        </Text>
                        <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{who}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("terms.form.remove", { title, name: who })}
                        onPress={() =>
                          setOfficers((list) => list.filter((x) => x.user_id !== o.user_id))
                        }
                        style={{
                          width: theme.size.touchMin,
                          height: theme.size.touchMin,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <LineIcon name="close" color={theme.colors.inkMuted} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}
            <Button
              variant="soft"
              label={t("terms.form.add")}
              onPress={() => setSheet({ userId: null })}
            />
            <Text style={caption}>{t(term ? "terms.form.activeHint" : "terms.form.newHint")}</Text>
          </View>
        </>
      ) : null}

      <BottomSheet
        visible={sheet != null}
        title={
          sheet?.userId
            ? t("terms.form.pickTitle", { name: memberName(sheet.userId) })
            : t("terms.form.pickMember")
        }
        closeLabel={t("club.settings.close")}
        onClose={() => setSheet(null)}
      >
        <View accessibilityRole="radiogroup">
          {(sheet?.userId
            ? titles.map((x) => ({ key: x.id, label: x.name, onPress: () => pickTitle(x.id) }))
            : pickable.map((m) => ({
                key: m.user_id,
                label: m.is_placeholder ? `${m.name}, ${t("roster.badgeNotJoined")}` : m.name,
                onPress: () => setSheet({ userId: m.user_id }),
              }))
          ).map((row, i) => {
            const checked =
              sheet?.userId != null &&
              officers.some((o) => o.user_id === sheet.userId && o.title_id === row.key);
            return (
              <Pressable
                key={row.key}
                accessibilityRole="radio"
                accessibilityLabel={row.label}
                accessibilityState={{ checked }}
                aria-checked={checked}
                onPress={row.onPress}
                style={{
                  minHeight: theme.size.touchMin + theme.space[1],
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.space[3],
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.colors.line,
                }}
              >
                <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                  {row.label}
                </Text>
                {checked ? <LineIcon name="check" color={theme.colors.brand} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </ScrollScreen>
  );
}
