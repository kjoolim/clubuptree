import { useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { useTheme } from "../../../ui/theme";
import { listClubMembers, type ClubMember } from "../membersApi";
import {
  getBmSettings,
  listMemberGrades,
  setMemberGrade,
  updateBmSettings,
  type MemberGradeRow,
} from "../gradesApi";
import { useClubStore } from "../clubStore";

/** SCR-614 급수 관리 — 단계 편집·회원별 급수 (FR-I02) */
export function GradesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const isAdmin = ["owner", "admin"].includes(
    clubs.find((c) => c.id === activeClubId)?.role ?? "",
  );

  const [grades, setGrades] = useState<string[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [memberGrades, setMemberGrades] = useState<Map<string, MemberGradeRow>>(new Map());
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draftGrade, setDraftGrade] = useState("");
  const [editUser, setEditUser] = useState<ClubMember | null>(null);
  const [pickGrade, setPickGrade] = useState<string | null>(null);
  const [regionNote, setRegionNote] = useState("");

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const [settings, rows, list] = await Promise.all([
      getBmSettings(activeClubId),
      listClubMembers(activeClubId),
      listMemberGrades(activeClubId),
    ]);
    setGrades(settings.bm_grades);
    setMembers(rows);
    setMemberGrades(new Map(list.map((g) => [g.user_id, g])));
  }, [activeClubId]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void reload()
        .then(() => {
          if (alive) setError(false);
        })
        .catch(() => {
          if (alive) setError(true);
        });
      return () => {
        alive = false;
      };
    }, [reload]),
  );

  async function addGrade() {
    if (!activeClubId || !isAdmin) return;
    const g = draftGrade.trim();
    if (!g || grades.includes(g)) return;
    setBusy(true);
    try {
      const next = await updateBmSettings(activeClubId, { bm_grades: [...grades, g] });
      setGrades(next.bm_grades);
      setDraftGrade("");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function removeGrade(g: string) {
    if (!activeClubId || !isAdmin || grades.length <= 1) return;
    setBusy(true);
    try {
      const next = await updateBmSettings(activeClubId, {
        bm_grades: grades.filter((x) => x !== g),
      });
      setGrades(next.bm_grades);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function openMember(m: ClubMember) {
    if (!isAdmin) return;
    const existing = memberGrades.get(m.user_id);
    setEditUser(m);
    setPickGrade(existing?.grade ?? grades[0] ?? null);
    setRegionNote(existing?.region_note ?? "");
  }

  async function saveMember() {
    if (!activeClubId || !editUser || !pickGrade) return;
    setBusy(true);
    try {
      await setMemberGrade({
        clubId: activeClubId,
        userId: editUser.user_id,
        grade: pickGrade,
        regionNote: regionNote.trim() || null,
      });
      await reload();
      setEditUser(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function clearMember() {
    if (!activeClubId || !editUser) return;
    setBusy(true);
    try {
      await setMemberGrade({
        clubId: activeClubId,
        userId: editUser.user_id,
        grade: null,
      });
      await reload();
      setEditUser(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    minHeight: theme.size.touchMin,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
    ...theme.text.body,
  } as const;

  return (
    <ScrollScreen
      title={t("club.grades.title")}
      backLabel={t("me.back")}
      fallbackHref={"/club/settings" as Href}
      contentContainerStyle={{ gap: theme.space[4] }}
    >
      {error ? <Banner tone="danger" message={t("club.grades.error")} /> : null}
      {!isAdmin ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("club.grades.readOnly")}
        </Text>
      ) : null}

      <View style={{ gap: theme.space[2] }}>
        <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
          {t("club.grades.steps")}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("club.grades.stepsHint")}
        </Text>
        {grades.map((g) => (
          <View
            key={g}
            style={{
              minHeight: theme.size.touchMin,
              flexDirection: "row",
              alignItems: "center",
              gap: theme.space[2],
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line,
            }}
          >
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink, flex: 1 }}>{g}</Text>
            {isAdmin ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("club.grades.removeStep", { grade: g })}
                disabled={busy || grades.length <= 1}
                onPress={() => void removeGrade(g)}
                style={{ minHeight: theme.size.touchMin, minWidth: theme.size.touchMin, justifyContent: "center" }}
              >
                <Text style={{ ...theme.text.label, color: theme.colors.danger }}>
                  {t("club.grades.remove")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {isAdmin ? (
          <View style={{ flexDirection: "row", gap: theme.space[2], alignItems: "center" }}>
            <TextInput
              value={draftGrade}
              onChangeText={setDraftGrade}
              maxLength={20}
              placeholder={t("club.grades.addPlaceholder")}
              placeholderTextColor={theme.colors.inkMuted}
              accessibilityLabel={t("club.grades.addPlaceholder")}
              style={{ ...inputStyle, flex: 1 }}
            />
            <Button
              label={t("club.grades.add")}
              onPress={() => void addGrade()}
              loading={busy}
              disabled={!draftGrade.trim()}
              accessibilityLabel={t("club.grades.add")}
            />
          </View>
        ) : null}
      </View>

      <View style={{ gap: theme.space[2] }}>
        <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
          {t("club.grades.members")}
        </Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t("club.grades.membersHint")}
        </Text>
        {members.map((m) => {
          const g = memberGrades.get(m.user_id);
          const name = m.name;
          const subtitle = g
            ? g.region_note
              ? `${g.grade} · ${g.region_note}`
              : g.grade
            : t("club.grades.none");
          return (
            <Pressable
              key={m.user_id}
              accessibilityRole={isAdmin ? "button" : "text"}
              accessibilityLabel={
                m.is_placeholder
                  ? `${name}, ${t("roster.badgeNotJoined")}, ${subtitle}`
                  : `${name}, ${subtitle}`
              }
              disabled={!isAdmin}
              onPress={() => openMember(m)}
              style={{
                minHeight: theme.size.touchMin,
                flexDirection: "row",
                alignItems: "center",
                gap: theme.space[2],
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.line,
                paddingVertical: theme.space[2],
              }}
            >
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2], flexWrap: "wrap" }}>
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{name}</Text>
                  {m.is_placeholder ? (
                    <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                  ) : null}
                </View>
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{subtitle}</Text>
              </View>
              {isAdmin ? (
                <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>›</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <BottomSheet
        visible={editUser != null}
        title={t("club.grades.editMember")}
        closeLabel={t("club.settings.close")}
        onClose={() => setEditUser(null)}
      >
        <View style={{ gap: theme.space[3] }} accessibilityRole="radiogroup">
          {grades.map((g, i) => {
            const checked = pickGrade === g;
            return (
              <Pressable
                key={g}
                accessibilityRole="radio"
                accessibilityLabel={g}
                accessibilityState={{ checked }}
                onPress={() => setPickGrade(g)}
                style={{
                  minHeight: theme.size.touchMin,
                  flexDirection: "row",
                  alignItems: "center",
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.colors.line,
                }}
              >
                <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>{g}</Text>
                {checked ? <LineIcon name="check" color={theme.colors.brand} /> : null}
              </Pressable>
            );
          })}
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{t("club.grades.regionNote")}</Text>
          <TextInput
            value={regionNote}
            onChangeText={setRegionNote}
            maxLength={40}
            placeholder={t("club.grades.regionNotePlaceholder")}
            placeholderTextColor={theme.colors.inkMuted}
            accessibilityLabel={t("club.grades.regionNote")}
            style={inputStyle}
          />
          <Button
            label={t("club.grades.save")}
            onPress={() => void saveMember()}
            loading={busy}
            size="lg"
            accessibilityLabel={t("club.grades.save")}
          />
          <Button
            label={t("club.grades.clear")}
            onPress={() => void clearMember()}
            loading={busy}
            variant="secondary"
            accessibilityLabel={t("club.grades.clear")}
          />
        </View>
      </BottomSheet>
    </ScrollScreen>
  );
}
