import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, Text, TextInput, View } from "react-native";

import {
  parseBylawText,
  standardBylawTemplate,
  type BylawArticleDraft,
  type BylawParseWarning,
} from "@clubuptree/core";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { activateBylaw, getClubBylaw, saveBylawDraft } from "../api";

function warnKey(code: BylawParseWarning["code"]): string {
  if (code === "duplicate_number") return "bylaws.edit.warnDuplicate";
  if (code === "missing_number") return "bylaws.edit.warnMissing";
  if (code === "empty_body") return "bylaws.edit.warnEmptyBody";
  return "bylaws.edit.warnMissingTitle";
}

export function BylawsEditScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [paste, setPaste] = useState("");
  const [reason, setReason] = useState("");
  const [articles, setArticles] = useState<BylawArticleDraft[]>([]);
  const [warnings, setWarnings] = useState<BylawParseWarning[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeClubId) return;
    const current = await getClubBylaw(activeClubId);
    if (current.articles.length === 0) return;
    setArticles(
      current.articles.map((a, i) => ({
        chapter: a.chapter ?? null,
        ord: i + 1,
        number: a.number,
        title: a.title,
        body: a.body,
      })),
    );
  }, [activeClubId]);

  useEffect(() => {
    void load().catch(() => setError(t("bylaws.edit.error")));
  }, [load, t]);

  function applyParse() {
    const r = parseBylawText(paste);
    setArticles(r.articles);
    setWarnings(r.warnings);
  }

  function loadTemplate() {
    const next = standardBylawTemplate();
    setArticles(next);
    setWarnings([]);
    setPaste("");
  }

  function update(i: number, patch: Partial<BylawArticleDraft>) {
    setArticles((prev) => prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));
  }

  async function persist(activate: boolean): Promise<boolean> {
    if (!activeClubId || articles.length === 0) return false;
    setBusy(true);
    setError(null);
    try {
      const id = await saveBylawDraft(activeClubId, articles, reason);
      if (activate) {
        await activateBylaw(id);
        setNotice(t("bylaws.edit.activated"));
        router.replace("/bylaws" as Href);
      } else {
        setNotice(t("bylaws.edit.saved"));
      }
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(msg.includes("FORBIDDEN") ? t("bylaws.edit.forbidden") : t("bylaws.edit.error"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function onActivate() {
    Alert.alert(t("bylaws.edit.activate"), t("bylaws.edit.confirmActivate"), [
      { text: t("bylaws.edit.saveDraft"), style: "cancel" },
      { text: t("bylaws.edit.activate"), onPress: () => void persist(true) },
    ]);
  }

  async function onOpenVote() {
    const ok = await persist(false);
    if (ok) router.push("/bylaws/vote/new" as Href);
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t("bylaws.edit.title")}
        backLabel={t("me.back")}
        fallbackHref={"/bylaws" as Href}
      >
        <Banner tone="warning" message={t("bylaws.edit.forbidden")} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t("bylaws.edit.title")}
      backLabel={t("me.back")}
      fallbackHref={"/bylaws" as Href}
      footer={
        <BottomActionBar
          hint={notice ?? undefined}
          actions={[
            {
              label: t("bylaws.edit.saveDraft"),
              onPress: () => void persist(false),
              variant: "secondary",
              disabled: busy || articles.length === 0,
            },
            {
              label: t("bylaws.edit.activate"),
              onPress: onActivate,
              variant: "primary",
              disabled: busy || articles.length === 0,
            },
          ]}
        />
      }
    >
      {error ? <Banner tone="danger" message={error} /> : null}
      <TextInput
        accessibilityLabel={t("bylaws.edit.paste")}
        value={paste}
        onChangeText={setPaste}
        placeholder={t("bylaws.edit.pasteHint")}
        placeholderTextColor={theme.colors.inkMuted}
        multiline
        style={{
          ...theme.text.body,
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          minHeight: 120,
          padding: theme.space[3],
          textAlignVertical: "top",
        }}
      />
      <View style={{ flexDirection: "row", gap: theme.space[2], flexWrap: "wrap" }}>
        <Button label={t("bylaws.edit.parse")} onPress={applyParse} variant="secondary" />
        <Button label={t("bylaws.edit.template")} onPress={loadTemplate} variant="secondary" />
      </View>
      {warnings.length > 0 ? (
        <Banner
          tone="warning"
          message={`${t("bylaws.edit.warnings")} · ${warnings
            .map((w) => t(warnKey(w.code), { number: w.articleNumber ?? "" }))
            .join(" · ")}`}
        />
      ) : null}

      <TextInput
        accessibilityLabel={t("bylaws.edit.reason")}
        value={reason}
        onChangeText={setReason}
        placeholder={t("bylaws.edit.reasonPlaceholder")}
        placeholderTextColor={theme.colors.inkMuted}
        style={{
          ...theme.text.body,
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          minHeight: theme.size.touchMin,
          paddingHorizontal: theme.space[3],
        }}
      />

      {articles.map((a, i) => (
        <Card key={`${a.number}-${i}`}>
          <View style={{ gap: theme.space[2] }}>
            <TextInput
              accessibilityLabel={t("bylaws.edit.chapter")}
              value={a.chapter ?? ""}
              onChangeText={(v) => update(i, { chapter: v || null })}
              placeholder={t("bylaws.edit.chapter")}
              placeholderTextColor={theme.colors.inkMuted}
              style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
            />
            <TextInput
              accessibilityLabel={t("bylaws.edit.number")}
              value={a.number}
              onChangeText={(v) => update(i, { number: v })}
              style={{ ...theme.text.label, color: theme.colors.ink }}
            />
            <TextInput
              accessibilityLabel={t("bylaws.edit.articleTitle")}
              value={a.title}
              onChangeText={(v) => update(i, { title: v })}
              style={{ ...theme.text.heading, color: theme.colors.ink }}
            />
            <TextInput
              accessibilityLabel={t("bylaws.edit.body")}
              value={a.body}
              onChangeText={(v) => update(i, { body: v })}
              multiline
              style={{
                ...theme.text.body,
                color: theme.colors.ink,
                minHeight: 72,
                textAlignVertical: "top",
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("bylaws.edit.removeArticle")}
              onPress={() => setArticles((prev) => prev.filter((_, idx) => idx !== i))}
              style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.danger }}>
                {t("bylaws.edit.removeArticle")}
              </Text>
            </Pressable>
          </View>
        </Card>
      ))}
      <Button
        label={t("bylaws.edit.addArticle")}
        onPress={() =>
          setArticles((prev) => [
            ...prev,
            {
              chapter: prev[prev.length - 1]?.chapter ?? null,
              ord: prev.length + 1,
              number: `제${prev.length + 1}조`,
              title: "",
              body: "",
            },
          ])
        }
        variant="secondary"
      />
      <Button
        label={t("bylaws.edit.openVote")}
        onPress={() => void onOpenVote()}
        variant="secondary"
        disabled={busy || articles.length === 0}
      />
    </ScrollScreen>
  );
}
