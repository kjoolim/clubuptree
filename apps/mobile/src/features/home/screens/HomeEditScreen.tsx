import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { LineIcon } from "../../../ui/LineIcon";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Toggle } from "../../../ui/Toggle";
import { useTheme } from "../../../ui/theme";
import { clubColors, fontFamily } from "../../../ui/tokens";
import { updateClub, UpdateClubFailed } from "../../club/infoApi";
import { useClubStore } from "../../club/clubStore";
import {
  getClubCoverInfo,
  getHomeLayoutEditor,
  publishHomeLayout,
  revertHomeLayout,
  saveHomeLayoutDraft,
} from "../api";
import { blocksForSave, moveBlock, type HomeBlock } from "../homeLayout";
import { useHomePreviewStore } from "../previewStore";

const CUSTOM_TEXT_MAX = 500;

/** SCR-106 클럽 홈 편집 — 색·블록 켜기/순서·미리보기·게시·되돌리기 (FR-E01~E04, FLOW-12) */
export function HomeEditScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<HomeBlock[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [template, setTemplate] = useState<string | null>(null);
  const [canRevert, setCanRevert] = useState(false);
  const [themeColor, setThemeColor] = useState<string>(clubColors[0].hex);
  const [intro, setIntro] = useState("");
  const [customOpen, setCustomOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!activeClubId) return;
    setLoading(true);
    setError(null);
    try {
      const [layout, cover] = await Promise.all([
        getHomeLayoutEditor(activeClubId),
        getClubCoverInfo(activeClubId),
      ]);
      setBlocks(layout.blocks);
      setDraftId(layout.draftId);
      setTemplate(layout.template);
      setCanRevert(layout.canRevert);
      setThemeColor(cover.theme_color);
      setIntro(cover.intro ?? "");
    } catch {
      setError(t("homeEdit.loadError"));
    } finally {
      setLoading(false);
    }
  }, [activeClubId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!activeClubId || !club) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("screens.club.empty")}
        </Text>
      </View>
    );
  }

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t("homeEdit.title")}
          leading={{
            kind: "close",
            label: t("homeEdit.cancel"),
            onPress: () => router.back(),
          }}
        />
        <View style={{ padding: theme.space[4] }}>
          <Banner tone="warning" message={t("homeEdit.adminOnly")} />
        </View>
      </View>
    );
  }

  function setEnabled(index: number, enabled: boolean) {
    setBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, enabled } : b)));
  }

  function setCustomText(index: number, text: string) {
    setBlocks((prev) =>
      prev.map((b, i) =>
        i === index ? { ...b, config: { ...b.config, text: text.slice(0, CUSTOM_TEXT_MAX) } } : b,
      ),
    );
  }

  async function persistDraft(): Promise<string> {
    const id = await saveHomeLayoutDraft(
      activeClubId!,
      blocksForSave(blocks),
      template,
      draftId,
    );
    setDraftId(id);
    return id;
  }

  async function onPublish() {
    setBusy(true);
    setError(null);
    try {
      try {
        await updateClub(activeClubId!, { theme_color: themeColor, intro: intro.trim() || null });
      } catch (e) {
        if (!(e instanceof UpdateClubFailed)) throw e;
        setError(t("homeEdit.saveError"));
        return;
      }
      const id = await persistDraft();
      await publishHomeLayout(id);
      setCanRevert(true);
      setDraftId(null);
      useHomePreviewStore.getState().setPreviewDraft(false);
      router.replace("/(tabs)/home" as Href);
    } catch {
      setError(t("homeEdit.publishError"));
    } finally {
      setBusy(false);
    }
  }

  async function onRevert() {
    if (!canRevert) return;
    setBusy(true);
    setError(null);
    try {
      await revertHomeLayout(activeClubId!);
      await load();
    } catch {
      setError(t("homeEdit.revertError"));
    } finally {
      setBusy(false);
    }
  }

  async function onPreview() {
    setBusy(true);
    setError(null);
    try {
      // 초안 저장 후 홈에서 draft를 잠깐 보여 줌. 색·소개는 게시 때 반영 (FR-E04)
      await persistDraft();
      useHomePreviewStore.getState().setPreviewDraft(true);
      router.push("/(tabs)/home" as Href);
    } catch {
      setError(t("homeEdit.saveError"));
    } finally {
      setBusy(false);
    }
  }

  const swatches = (() => {
    const known = clubColors.some((c) => c.hex.toLowerCase() === themeColor.toLowerCase());
    return known
      ? [...clubColors]
      : [{ key: "custom" as const, hex: themeColor }, ...clubColors];
  })();

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("homeEdit.title")}
        leading={{
          kind: "close",
          label: t("homeEdit.cancel"),
          onPress: () => router.back(),
        }}
        trailing={{
          label: t("homeEdit.revert"),
          onPress: () => {
            if (!canRevert || busy) return;
            void onRevert();
          },
          accessibilityLabel: canRevert
            ? t("homeEdit.revert")
            : t("homeEdit.revertDisabled"),
        }}
      />
      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={theme.colors.brand} accessibilityLabel={t("homeEdit.loading")} />
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={{
              padding: theme.space[4],
              paddingBottom: theme.space[8],
              gap: theme.space[4],
            }}
          >
            {error ? <Banner tone="danger" message={error} /> : null}
            {!canRevert ? (
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t("homeEdit.revertDisabled")}
              </Text>
            ) : null}

            <View style={{ gap: theme.space[2] }}>
              <Text
                accessibilityRole="header"
                style={{ ...theme.text.label, fontFamily: fontFamily.semibold, color: theme.colors.ink }}
              >
                {t("homeEdit.color")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2], alignItems: "center" }}>
                {swatches.map((c) => {
                  const checked = c.hex.toLowerCase() === themeColor.toLowerCase();
                  return (
                    <Pressable
                      key={c.key + c.hex}
                      accessibilityRole="button"
                      accessibilityLabel={t(`homeEdit.colorSwatch.${c.key}`, {
                        defaultValue: t("homeEdit.colorCustom"),
                      })}
                      accessibilityState={{ selected: checked }}
                      onPress={() => setThemeColor(c.hex)}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: theme.radius.pill,
                        backgroundColor: c.hex,
                        borderWidth: checked ? 3 : 0,
                        borderColor: theme.colors.ink,
                      }}
                    />
                  );
                })}
              </View>
            </View>

            <View style={{ gap: theme.space[2] }}>
              <Text
                style={{ ...theme.text.label, fontFamily: fontFamily.semibold, color: theme.colors.ink }}
              >
                {t("homeEdit.intro")}
              </Text>
              <TextInput
                value={intro}
                onChangeText={setIntro}
                placeholder={t("homeEdit.introPlaceholder")}
                accessibilityLabel={t("homeEdit.intro")}
                maxLength={200}
                style={{
                  minHeight: theme.size.touchMin,
                  borderWidth: 1,
                  borderColor: theme.colors.lineStrong,
                  borderRadius: theme.radius.sm,
                  paddingHorizontal: theme.space[3],
                  ...theme.text.body,
                  color: theme.colors.ink,
                  backgroundColor: theme.colors.surface,
                }}
              />
            </View>

            <View style={{ gap: theme.space[2] }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text
                  accessibilityRole="header"
                  style={{ ...theme.text.label, fontFamily: fontFamily.semibold, color: theme.colors.ink }}
                >
                  {t("homeEdit.blocks")}
                </Text>
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                  {t("homeEdit.blocksHint")}
                </Text>
              </View>
              <View
                style={{
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  overflow: "hidden",
                }}
              >
                {blocks.map((b, index) => (
                  <BlockRow
                    key={b.key}
                    block={b}
                    index={index}
                    isFirst={index === 0}
                    isLast={index === blocks.length - 1}
                    customOpen={customOpen === index}
                    onToggle={(on) => setEnabled(index, on)}
                    onMove={(dir) => setBlocks((prev) => moveBlock(prev, index, dir))}
                    onOpenCustom={() => setCustomOpen(customOpen === index ? null : index)}
                    onCustomText={(text) => setCustomText(index, text)}
                  />
                ))}
              </View>
            </View>
          </ScrollView>
          <BottomActionBar
            actions={[
              {
                label: t("homeEdit.preview"),
                onPress: () => void onPreview(),
                variant: "secondary",
                disabled: busy,
              },
              {
                label: t("homeEdit.publish"),
                onPress: () => void onPublish(),
                variant: "primary",
                disabled: busy,
              },
            ]}
          />
        </>
      )}
    </View>
  );
}

function BlockRow({
  block,
  index,
  isFirst,
  isLast,
  customOpen,
  onToggle,
  onMove,
  onOpenCustom,
  onCustomText,
}: {
  block: HomeBlock;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  customOpen: boolean;
  onToggle: (on: boolean) => void;
  onMove: (dir: -1 | 1) => void;
  onOpenCustom: () => void;
  onCustomText: (text: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const name = t(`homeBlock.${block.key}` as const);
  const noteKey =
    block.key === "next_event"
      ? "homeEdit.note.next_event"
      : block.key === "dues_status"
        ? "homeEdit.note.dues_status"
        : null;

  return (
    <View
      style={{
        borderTopWidth: index === 0 ? 0 : 1,
        borderTopColor: theme.colors.line,
        paddingVertical: theme.space[1],
        paddingRight: theme.space[1],
        paddingLeft: theme.space[2],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2], minHeight: 52 }}>
        <View style={{ flexDirection: "row" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("homeEdit.moveUp", { name })}
            disabled={isFirst}
            onPress={() => onMove(-1)}
            style={{
              width: 36,
              height: theme.size.touchMin,
              alignItems: "center",
              justifyContent: "center",
              opacity: isFirst ? 0.35 : 1,
            }}
          >
            <LineIcon name="chevronUp" color={theme.colors.inkMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("homeEdit.moveDown", { name })}
            disabled={isLast}
            onPress={() => onMove(1)}
            style={{
              width: 36,
              height: theme.size.touchMin,
              alignItems: "center",
              justifyContent: "center",
              opacity: isLast ? 0.35 : 1,
            }}
          >
            <LineIcon name="chevronDown" color={theme.colors.inkMuted} />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("homeEdit.moveLabel", { name })}
          onPress={() => {
            if (block.key === "custom_text") onOpenCustom();
          }}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Text
            style={{
              ...theme.text.bodyStrong,
              color: block.enabled ? theme.colors.ink : theme.colors.inkMuted,
            }}
            numberOfLines={1}
          >
            {name}
            {noteKey ? (
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t(noteKey)}
              </Text>
            ) : null}
          </Text>
        </Pressable>
        <Toggle
          value={block.enabled}
          onValueChange={onToggle}
          accessibilityLabel={t("homeEdit.toggle", { name })}
        />
      </View>
      {block.key === "custom_text" && (customOpen || block.enabled) ? (
        <TextInput
          value={block.config.text ?? ""}
          onChangeText={onCustomText}
          placeholder={t("homeEdit.customPlaceholder")}
          accessibilityLabel={t("homeBlock.custom_text")}
          maxLength={CUSTOM_TEXT_MAX}
          multiline
          style={{
            marginBottom: theme.space[2],
            marginLeft: theme.space[2],
            minHeight: theme.size.touchMin,
            borderWidth: 1,
            borderColor: theme.colors.lineStrong,
            borderRadius: theme.radius.sm,
            padding: theme.space[3],
            ...theme.text.body,
            color: theme.colors.ink,
          }}
        />
      ) : null}
    </View>
  );
}
