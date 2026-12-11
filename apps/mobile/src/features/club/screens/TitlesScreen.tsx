import { useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../clubStore";
import {
  archiveTitle,
  listTitles,
  reorderTitles,
  rpcErrorCode,
  upsertTitle,
  type ClubTitle,
} from "../termsApi";
import { activeTitles, moveTitle, titleRoleLabel, type Translate } from "../termView";

type Draft = { id?: string; name: string; role: "admin" | "member"; isOwner: boolean };

/** SCR-433a 직책 관리 (FR-A23, T-120): 추가·이름 변경·순서·권한·삭제(보관), 회장 직책 고정 */
export function TitlesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const tr: Translate = (k, o) => t(k, o ?? {});
  const club = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = club?.id ?? null;
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [titles, setTitles] = useState<ClubTitle[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!clubId) return;
    setLoadError(false);
    try {
      setTitles(await listTitles(clubId));
    } catch {
      setLoadError(true);
    }
  }, [clubId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const active = titles ? activeTitles(titles) : [];
  const archivedCount = titles ? titles.length - active.length : 0;

  async function run(action: () => Promise<unknown>, onError: (code: string | null) => void) {
    setBusy(true);
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      onError(rpcErrorCode(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function move(id: string, delta: -1 | 1) {
    if (!clubId) return;
    const next = moveTitle(
      active.map((x) => x.id),
      id,
      delta,
    );
    if (!next) return;
    setListError(null);
    await run(
      () => reorderTitles(clubId, next),
      () => setListError(t("titles.saveError")),
    );
  }

  async function save() {
    if (!clubId || !draft) return;
    setSheetError(null);
    const name = draft.name.trim();
    if (!name) {
      setSheetError(t("titles.duplicate"));
      return;
    }
    const ok = await run(
      () => upsertTitle(clubId, { id: draft.id, name, role: draft.role }),
      (code) =>
        setSheetError(t(code === "VALIDATION_FAILED" ? "titles.duplicate" : "titles.saveError")),
    );
    if (ok) setDraft(null);
  }

  async function archive() {
    if (!draft?.id) return;
    setSheetError(null);
    const id = draft.id;
    const ok = await run(
      () => archiveTitle(id),
      (code) => setSheetError(t(code === "INVALID_STATE" ? "titles.inUse" : "titles.saveError")),
    );
    if (ok) setDraft(null);
  }

  const open = (title?: ClubTitle) => {
    setSheetError(null);
    setDraft(
      title
        ? {
            id: title.id,
            name: title.name,
            role: title.role === "member" ? "member" : "admin",
            isOwner: title.is_owner,
          }
        : { name: "", role: "admin", isOwner: false },
    );
  };

  const section = { ...theme.text.label, color: theme.colors.inkMuted } as const;
  const iconButton = (label: string, name: "chevronUp" | "chevronDown", onPress?: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress || busy }}
      disabled={!onPress || busy}
      onPress={onPress}
      style={{
        width: theme.size.touchMin,
        height: theme.size.touchMin,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <LineIcon name={name} color={onPress ? theme.colors.inkMuted : theme.colors.line} />
    </Pressable>
  );

  return (
    <ScrollScreen
      title={t("titles.title")}
      backLabel={t("titles.back")}
      fallbackHref={"/club/terms" as Href}
    >
      {loadError ? (
        <>
          <Banner tone="danger" message={t("titles.error")} />
          <Button label={t("titles.retry")} variant="secondary" onPress={() => void load()} />
        </>
      ) : null}
      {listError ? <Banner tone="danger" message={listError} /> : null}
      {!titles && !loadError ? <Skeleton height={theme.size.touchMin * 4} /> : null}

      {titles ? (
        <View style={{ gap: theme.space[2] }}>
          <Text accessibilityRole="header" style={section}>
            {t("titles.list")}
          </Text>
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              paddingLeft: theme.space[4],
            }}
          >
            {active.map((x, i) => (
              <View
                key={x.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  minHeight: theme.size.touchMin + theme.space[4],
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.colors.line,
                }}
              >
                <Pressable
                  accessibilityRole={isAdmin ? "button" : "text"}
                  accessibilityLabel={`${x.name}, ${titleRoleLabel(x, tr)}`}
                  disabled={!isAdmin}
                  onPress={() => open(x)}
                  style={{ flex: 1, gap: theme.space[1], paddingVertical: theme.space[2] }}
                >
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                    {x.name}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {titleRoleLabel(x, tr)}
                  </Text>
                </Pressable>
                {isAdmin ? (
                  <>
                    {iconButton(
                      t("titles.up", { name: x.name }),
                      "chevronUp",
                      i > 0 ? () => void move(x.id, -1) : undefined,
                    )}
                    {iconButton(
                      t("titles.down", { name: x.name }),
                      "chevronDown",
                      i < active.length - 1 ? () => void move(x.id, 1) : undefined,
                    )}
                  </>
                ) : null}
              </View>
            ))}
          </View>
          {isAdmin ? (
            <Button
              size="lg"
              variant="soft"
              label={t("titles.addPlus")}
              accessibilityLabel={t("titles.add")}
              onPress={() => open()}
            />
          ) : (
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("titles.readOnly")}
            </Text>
          )}
        </View>
      ) : null}

      {titles ? (
        <View style={{ gap: theme.space[1] }}>
          {archivedCount > 0 ? (
            <Text accessibilityRole="header" style={section}>
              {t("titles.archived", { count: archivedCount })}
            </Text>
          ) : null}
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("titles.archivedHint")}
          </Text>
        </View>
      ) : null}

      <BottomSheet
        visible={draft != null}
        title={t(draft?.id ? "titles.editTitle" : "titles.newTitle")}
        closeLabel={t("club.settings.close")}
        onClose={() => setDraft(null)}
      >
        {draft ? (
          <View style={{ gap: theme.space[3] }}>
            {sheetError ? <Banner tone="danger" message={sheetError} /> : null}
            <View style={{ gap: theme.space[1] }}>
              <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                {t("titles.name")}
              </Text>
              <TextInput
                value={draft.name}
                onChangeText={(name) => setDraft({ ...draft, name })}
                accessibilityLabel={t("titles.name")}
                placeholder={t("titles.namePlaceholder")}
                placeholderTextColor={theme.colors.lineStrong}
                maxLength={20}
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
            <View style={{ gap: theme.space[1] }}>
              <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                {t("titles.role")}
              </Text>
              {draft.isOwner ? (
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                  {t("titles.ownerRoleHint")}
                </Text>
              ) : (
                <View
                  accessibilityRole="radiogroup"
                  style={{ flexDirection: "row", gap: theme.space[2] }}
                >
                  {(["admin", "member"] as const).map((role) => {
                    const checked = draft.role === role;
                    const label = t(role === "admin" ? "titles.roleAdmin" : "titles.roleMember");
                    return (
                      <Pressable
                        key={role}
                        accessibilityRole="radio"
                        accessibilityLabel={label}
                        accessibilityState={{ checked }}
                        aria-checked={checked}
                        onPress={() => setDraft({ ...draft, role })}
                        style={{
                          flex: 1,
                          minHeight: theme.size.touchMin,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: theme.radius.md,
                          borderWidth: 1,
                          borderColor: checked ? theme.colors.brand : theme.colors.lineStrong,
                          backgroundColor: checked ? theme.colors.brandSoft : theme.colors.surface,
                        }}
                      >
                        <Text
                          style={{
                            ...theme.text.body,
                            color: checked ? theme.colors.brandText : theme.colors.ink,
                          }}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
            <Button size="lg" label={t("titles.save")} loading={busy} onPress={() => void save()} />
            {draft.id && !draft.isOwner ? (
              <Button
                variant="danger-text"
                label={t("titles.archive")}
                disabled={busy}
                onPress={() => void archive()}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </ScrollScreen>
  );
}
