import { type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import { clubColors } from "../../../ui/tokens";
import { useClubStore } from "../clubStore";
import {
  CLUB_INTRO_MAX,
  CLUB_NAME_RANGE,
  CLUB_REGION_MAX,
  getClubInfo,
  updateClub,
  UpdateClubFailed,
  type ClubInfo,
  type ClubInfoPatch,
  type UpdateClubError,
} from "../infoApi";
import type { SportCode } from "../sport";

type Draft = Pick<ClubInfo, "name" | "sport" | "theme_color"> & { region: string; intro: string };

function toDraft(info: ClubInfo): Draft {
  return {
    name: info.name,
    sport: info.sport,
    theme_color: info.theme_color,
    region: info.region ?? "",
    intro: info.intro ?? "",
  };
}

function diff(info: ClubInfo, draft: Draft): ClubInfoPatch {
  const patch: ClubInfoPatch = {};
  if (draft.name.trim() !== info.name) patch.name = draft.name.trim();
  if (draft.sport !== info.sport) patch.sport = draft.sport;
  if (draft.theme_color !== info.theme_color) patch.theme_color = draft.theme_color;
  if (draft.region.trim() !== (info.region ?? "")) patch.region = draft.region.trim();
  if (draft.intro.trim() !== (info.intro ?? "")) patch.intro = draft.intro.trim();
  return patch;
}

/** SCR-424a 클럽 기본 정보 수정 (T-007c, FR-A01): 이름·글자 엠블럼 색·소개·종목·지역 */
export function ClubInfoScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs, setClubs } = useClubStore();
  const role = clubs.find((c) => c.id === activeClubId)?.role;
  const isAdmin = role === "owner" || role === "admin";
  const [info, setInfo] = useState<ClubInfo | null>(null);
  const [sportLocked, setSportLocked] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState<UpdateClubError | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!activeClubId) return;
    setLoadError(false);
    try {
      const next = await getClubInfo(activeClubId);
      setInfo(next.info);
      setSportLocked(next.sportLocked);
      setDraft(toDraft(next.info));
    } catch {
      setLoadError(true);
    }
  }, [activeClubId]);

  useEffect(() => {
    void load();
  }, [load]);

  function edit(next: Partial<Draft>) {
    setSaved(false);
    setSaveError(null);
    setDraft((d) => (d ? { ...d, ...next } : d));
  }

  const nameLength = draft?.name.trim().length ?? 0;
  const nameValid = nameLength >= CLUB_NAME_RANGE.min && nameLength <= CLUB_NAME_RANGE.max;
  const patch = info && draft ? diff(info, draft) : {};
  const dirty = Object.keys(patch).length > 0;

  async function save() {
    if (!activeClubId || !info || !draft || !dirty || !nameValid) return;
    setBusy(true);
    setSaveError(null);
    try {
      const next = await updateClub(activeClubId, patch);
      setInfo(next);
      setDraft(toDraft(next));
      setSaved(true);
      setClubs(
        useClubStore
          .getState()
          .clubs.map((c) => (c.id === next.id ? { ...c, name: next.name, sport: next.sport } : c)),
      );
    } catch (e) {
      setSaveError(e instanceof UpdateClubFailed ? e.kind : "failed");
      if (e instanceof UpdateClubFailed && e.kind === "sportLocked") setSportLocked(true);
    } finally {
      setBusy(false);
    }
  }

  const label = { ...theme.text.label, color: theme.colors.ink };
  const hint = { ...theme.text.caption, color: theme.colors.inkMuted };
  const input = {
    ...theme.text.body,
    minHeight: theme.size.touchMin,
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
  } as const;
  const editable = isAdmin && !busy;
  const swatches: { key: string; hex: string }[] =
    draft && !clubColors.some((c) => c.hex.toLowerCase() === info?.theme_color.toLowerCase())
      ? [{ key: "current", hex: info?.theme_color ?? "" }, ...clubColors]
      : [...clubColors];

  return (
    <ScrollScreen
      title={t("club.info.title")}
      backLabel={t("me.back")}
      fallbackHref={"/club/settings" as Href}
      footer={
        draft ? (
          <View
            style={{
              padding: theme.space[4],
              borderTopWidth: 1,
              borderTopColor: theme.colors.line,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Button
              label={t("club.info.save")}
              accessibilityLabel={t("club.info.save")}
              onPress={() => void save()}
              disabled={!editable || !dirty || !nameValid}
            />
          </View>
        ) : null
      }
    >
      {loadError ? <Banner tone="danger" message={t("club.info.loadError")} /> : null}
      {!isAdmin ? <Banner tone="info" message={t("club.info.adminOnly")} /> : null}
      {saveError ? <Banner tone="danger" message={t(`club.info.errors.${saveError}`)} /> : null}
      {saved ? <Banner tone="info" message={t("club.info.saved")} /> : null}

      {draft ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
            <View
              accessibilityLabel={t("club.info.emblemPreview", {
                letter: draft.name.trim().slice(0, 1),
              })}
              accessible
              style={{
                width: theme.size.buttonLg,
                height: theme.size.buttonLg,
                borderRadius: theme.radius.md,
                backgroundColor: draft.theme_color,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ ...theme.text.heading, color: theme.colors.onBrand }}>
                {draft.name.trim().slice(0, 1)}
              </Text>
            </View>
            <Text style={{ ...hint, flex: 1 }}>{t("club.info.emblemHint")}</Text>
          </View>

          <View style={{ gap: theme.space[2] }}>
            <Text style={label}>{t("club.info.name")}</Text>
            <TextInput
              value={draft.name}
              onChangeText={(name) => edit({ name })}
              maxLength={CLUB_NAME_RANGE.max}
              editable={editable}
              accessibilityLabel={t("club.info.name")}
              style={input}
            />
            <Text
              style={{ ...hint, color: nameValid ? theme.colors.inkMuted : theme.colors.danger }}
            >
              {t("club.info.nameHint", { count: nameLength })}
            </Text>
          </View>

          <View style={{ gap: theme.space[2] }}>
            <Text style={label}>{t("club.info.color")}</Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t("club.info.color")}
              style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}
            >
              {swatches.map((c) => {
                const checked = c.hex.toLowerCase() === draft.theme_color.toLowerCase();
                return (
                  <Pressable
                    key={c.key}
                    accessibilityRole="radio"
                    accessibilityLabel={t(`club.info.colors.${c.key}`)}
                    accessibilityState={{ checked, disabled: !editable }}
                    aria-checked={checked}
                    disabled={!editable}
                    onPress={() => edit({ theme_color: c.hex })}
                    style={{
                      width: theme.size.touchMin,
                      height: theme.size.touchMin,
                      borderRadius: theme.radius.pill,
                      backgroundColor: c.hex,
                      borderWidth: checked ? 3 : 0,
                      borderColor: theme.colors.ink,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {checked ? <LineIcon name="check" color={theme.colors.onBrand} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: theme.space[2] }}>
            <Text style={label}>{t("club.info.intro")}</Text>
            <TextInput
              value={draft.intro}
              onChangeText={(intro) => edit({ intro })}
              maxLength={CLUB_INTRO_MAX}
              multiline
              editable={editable}
              placeholder={t("club.info.introPlaceholder")}
              placeholderTextColor={theme.colors.inkMuted}
              accessibilityLabel={t("club.info.intro")}
              style={{
                ...input,
                minHeight: theme.size.touchMin * 2,
                paddingVertical: theme.space[2],
              }}
            />
            <Text style={hint}>
              {t("club.info.introCount", { count: draft.intro.length, max: CLUB_INTRO_MAX })}
            </Text>
          </View>

          <View style={{ gap: theme.space[2] }}>
            <Text style={label}>{t("club.info.sport")}</Text>
            <SegmentedControl
              options={[
                { value: "jokgu", label: t("club.create.sportJokgu") },
                { value: "golf", label: t("club.create.sportGolf") },
                { value: "badminton", label: t("club.create.sportBadminton") },
              ]}
              value={draft.sport}
              onChange={(v) => edit({ sport: v as SportCode })}
              accessibilityLabel={t("club.info.sport")}
              disabled={!editable || sportLocked}
            />
            <Text style={hint}>
              {sportLocked ? t("club.info.sportLocked") : t("club.info.sportHint")}
            </Text>
          </View>

          <View style={{ gap: theme.space[2] }}>
            <Text style={label}>{t("club.info.region")}</Text>
            <TextInput
              value={draft.region}
              onChangeText={(region) => edit({ region })}
              maxLength={CLUB_REGION_MAX}
              editable={editable}
              placeholder={t("club.info.regionPlaceholder")}
              placeholderTextColor={theme.colors.inkMuted}
              accessibilityLabel={t("club.info.region")}
              style={input}
            />
          </View>

          <Text style={hint}>{t("club.info.footer")}</Text>
        </>
      ) : null}
    </ScrollScreen>
  );
}
