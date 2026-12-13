/**
 * SCR-413 로컬 규칙 편집 (FLOW-08, FR-D03·D04, T-062)
 * 전용 목업 없음 — 리프레시 토큰·BottomActionBar. 화면당 brand 주행동 1개.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  defaultLocalRuleValue,
  formatLocalRuleValue,
  normalizeLocalRuleScope,
  parseLocalRuleValueSchema,
  type LocalRuleScope,
} from "@clubuptree/core";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Chip } from "../../../ui/Chip";
import { EmptyState } from "../../../ui/EmptyState";
import { ListRow } from "../../../ui/ListRow";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { SectionLabel } from "../../../ui/SectionLabel";
import { Skeleton } from "../../../ui/Skeleton";
import { Toggle } from "../../../ui/Toggle";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import {
  getLocalRule,
  listLocalRuleTemplates,
  listLocalRules,
  searchRules,
  upsertLocalRule,
  type LocalRuleTemplate,
  type LocalRuleWrite,
  type RuleSport,
} from "../api";
import { canSaveLocalRule, templateSchemaOf } from "../localRuleView";
import { scopeLabelKeys } from "../rulesView";

const SCOPES: LocalRuleScope[] = ["all", "screen", "field", "tournament", "regular"];

export function LocalRulesEditScreen() {
  const params = useLocalSearchParams<{ id?: string; template?: string; new?: string }>();
  const editing = Boolean(params.id || params.template || params.new === "1");
  return editing ? <LocalRuleForm /> : <LocalRuleList />;
}

function LocalRuleList() {
  const { t } = useTranslation();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const sport = (club?.sport ?? "golf") as RuleSport;
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [sheet, setSheet] = useState(false);

  const listQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "local", "list"],
    queryFn: () => listLocalRules(activeClubId!, { includeInactive: true }),
    enabled: Boolean(activeClubId),
  });
  const templatesQuery = useQuery({
    queryKey: ["rules", "templates", sport],
    queryFn: () => listLocalRuleTemplates(sport),
    enabled: Boolean(activeClubId) && isAdmin,
  });

  if (!club || !activeClubId) {
    return (
      <ScrollScreen
        title={t("rules.edit.title")}
        backLabel={t("rules.edit.back")}
        fallbackHref={"/rules" as Href}
      >
        <Banner tone="warning" message={t("rules.search.needClub")} />
      </ScrollScreen>
    );
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t("rules.edit.title")}
        backLabel={t("rules.edit.back")}
        fallbackHref={"/rules" as Href}
      >
        <Banner tone="warning" message={t("rules.edit.needAdmin")} />
      </ScrollScreen>
    );
  }

  const rows = listQuery.data ?? [];

  return (
    <ScrollScreen
      title={t("rules.edit.title")}
      backLabel={t("rules.edit.back")}
      fallbackHref={"/rules" as Href}
      trailing={{
        label: t("rules.edit.history"),
        onPress: () => router.push("/rules/local/history" as Href),
      }}
      footer={
        rows.length > 0 ? (
          <BottomActionBar
            actions={[
              {
                label: t("rules.edit.addTemplate"),
                onPress: () => setSheet(true),
                variant: "primary",
              },
            ]}
          />
        ) : undefined
      }
    >
      {listQuery.isError ? <Banner tone="danger" message={t("rules.edit.error")} /> : null}
      {listQuery.isLoading ? (
        <Skeleton height={72} accessibilityLabel={t("rules.edit.loading")} />
      ) : null}
      {!listQuery.isLoading && rows.length === 0 ? (
        <EmptyState
          message={t("rules.edit.empty")}
          actionLabel={t("rules.edit.addTemplate")}
          onAction={() => setSheet(true)}
        />
      ) : null}
      {rows.map((row, i) => (
        <ListRow
          key={row.id}
          title={row.title}
          subtitle={scopeLabelKeys(row.scope)
            .map((k) => t(k))
            .join(" · ")}
          value={row.is_active ? undefined : t("rules.edit.inactive")}
          onPress={() => router.push(`/rules/local/edit?id=${row.id}` as Href)}
          accessibilityLabel={row.title}
          last={i === rows.length - 1}
        />
      ))}
      <ListRow
        title={t("rules.edit.addCustom")}
        onPress={() => router.push("/rules/local/edit?new=1" as Href)}
        accessibilityLabel={t("rules.edit.addCustom")}
        last
      />

      <BottomSheet
        visible={sheet}
        title={t("rules.edit.templateSheet")}
        closeLabel={t("rules.edit.close")}
        onClose={() => setSheet(false)}
      >
        {(templatesQuery.data ?? []).map((tpl) => (
          <ListRow
            key={tpl.id}
            title={t(tpl.title_key)}
            subtitle={tpl.affects_scoring ? t("rules.templates.affectsScore") : undefined}
            onPress={() => {
              setSheet(false);
              router.push(`/rules/local/edit?template=${tpl.code}` as Href);
            }}
            accessibilityLabel={t(tpl.title_key)}
          />
        ))}
      </BottomSheet>
    </ScrollScreen>
  );
}

function LocalRuleForm() {
  const { t } = useTranslation();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id?: string; template?: string }>();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const sport = (club?.sport ?? "golf") as RuleSport;
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const templatesQuery = useQuery({
    queryKey: ["rules", "templates", sport],
    queryFn: () => listLocalRuleTemplates(sport),
    enabled: Boolean(activeClubId),
  });
  const existingQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "local", params.id, "edit"],
    queryFn: () => getLocalRule(params.id!, activeClubId!, { includeInactive: true }),
    enabled: Boolean(activeClubId && params.id),
  });

  const template: LocalRuleTemplate | undefined = (templatesQuery.data ?? []).find(
    (x) => x.code === params.template || x.id === existingQuery.data?.template_id,
  );
  const schema = template ? templateSchemaOf(template) : parseLocalRuleValueSchema(null);

  const seeded = useMemo(() => {
    if (existingQuery.data) {
      return {
        id: existingQuery.data.id,
        template_id: existingQuery.data.template_id,
        title: existingQuery.data.title,
        body: existingQuery.data.body,
        value: existingQuery.data.value,
        scope: normalizeLocalRuleScope(existingQuery.data.scope),
        related_article_id: existingQuery.data.related_article_id,
        is_active: existingQuery.data.is_active,
      } satisfies LocalRuleWrite;
    }
    if (template && schema) {
      return {
        template_id: template.id,
        title: t(template.title_key),
        body: "",
        value: defaultLocalRuleValue(schema),
        scope: ["all"] as string[],
        related_article_id: null,
        is_active: true,
      } satisfies LocalRuleWrite;
    }
    return {
      title: "",
      body: "",
      value: null,
      scope: ["all"] as string[],
      related_article_id: null,
      is_active: true,
    } satisfies LocalRuleWrite;
  }, [existingQuery.data, schema, t, template]);

  const [draft, setDraft] = useState<LocalRuleWrite | null>(null);
  const form = draft ?? seeded;
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [relatedQ, setRelatedQ] = useState("");

  const relatedQuery = useQuery({
    queryKey: ["club", activeClubId, "rules", "related-search", relatedQ, sport],
    queryFn: () => searchRules({ clubId: activeClubId!, query: relatedQ, sport }),
    enabled: relatedOpen && Boolean(activeClubId) && relatedQ.trim().length > 0,
  });

  function patch(next: Partial<LocalRuleWrite>) {
    setDraft({ ...form, ...next });
  }

  function toggleScope(scope: LocalRuleScope) {
    if (scope === "all") {
      patch({ scope: ["all"] });
      return;
    }
    const withoutAll = form.scope.filter((s) => s !== "all");
    const has = withoutAll.includes(scope);
    const next = has ? withoutAll.filter((s) => s !== scope) : [...withoutAll, scope];
    patch({ scope: normalizeLocalRuleScope(next) });
  }

  async function onSave() {
    if (!activeClubId || !canSaveLocalRule(form, schema)) return;
    setBusy(true);
    setError(false);
    try {
      const saved = await upsertLocalRule(activeClubId, {
        ...form,
        title: form.title.trim(),
        body: form.body.trim(),
        scope: normalizeLocalRuleScope(form.scope),
        value: schema ? form.value : null,
      });
      await queryClient.invalidateQueries({ queryKey: ["club", activeClubId, "rules"] });
      router.replace(`/rules/local/history?ruleId=${saved.rule_id}` as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t("rules.edit.title")}
        backLabel={t("rules.edit.back")}
        fallbackHref={"/rules/local/edit" as Href}
      >
        <Banner tone="warning" message={t("rules.edit.needAdmin")} />
      </ScrollScreen>
    );
  }

  const officialHits = (relatedQuery.data ?? []).filter((h) => h.source === "official");
  const valueLabel = schema ? formatLocalRuleValue(form.value ?? null, schema) : "";

  return (
    <ScrollScreen
      title={template ? t(template.title_key) : t("rules.edit.title")}
      backLabel={t("rules.edit.back")}
      fallbackHref={"/rules/local/edit" as Href}
      footer={
        <BottomActionBar
          actions={[
            {
              label: t("rules.edit.save"),
              onPress: () => void onSave(),
              variant: "primary",
              disabled: busy || !canSaveLocalRule(form, schema),
            },
          ]}
        />
      }
    >
      {error ? <Banner tone="danger" message={t("rules.edit.error")} /> : null}
      {params.id && existingQuery.isLoading ? (
        <Skeleton height={120} accessibilityLabel={t("rules.edit.loading")} />
      ) : null}

      <SectionLabel>{t("rules.edit.fieldTitle")}</SectionLabel>
      <TextInput
        accessibilityLabel={t("rules.edit.fieldTitle")}
        value={form.title}
        onChangeText={(title) => patch({ title })}
        placeholder={t("rules.edit.fieldTitle")}
        placeholderTextColor={theme.colors.inkMuted}
        style={inputStyle(theme)}
      />

      <SectionLabel>{t("rules.edit.fieldBody")}</SectionLabel>
      <TextInput
        accessibilityLabel={t("rules.edit.fieldBody")}
        value={form.body}
        onChangeText={(body) => patch({ body })}
        placeholder={t("rules.edit.fieldBody")}
        placeholderTextColor={theme.colors.inkMuted}
        multiline
        style={{ ...inputStyle(theme), minHeight: 120, textAlignVertical: "top" }}
      />

      {schema ? (
        <>
          <SectionLabel>{t("rules.edit.fieldValue")}</SectionLabel>
          {schema.type === "bool" ? (
            <Toggle
              value={form.value?.value === true}
              onValueChange={(on) => patch({ value: { value: on } })}
              accessibilityLabel={t("rules.edit.fieldValue")}
            />
          ) : (
            <TextInput
              accessibilityLabel={t("rules.edit.fieldValue")}
              value={
                form.value == null
                  ? ""
                  : typeof form.value.value === "boolean"
                    ? ""
                    : String(form.value.value)
              }
              onChangeText={(raw) => {
                if (schema.type === "int") {
                  const n = Number.parseInt(raw.replace(/[^\d-]/g, ""), 10);
                  patch({ value: { value: Number.isNaN(n) ? (schema.min ?? 0) : n } });
                  return;
                }
                patch({ value: { value: raw } });
              }}
              keyboardType={schema.type === "int" ? "number-pad" : "default"}
              placeholder={valueLabel || t("rules.edit.fieldValue")}
              placeholderTextColor={theme.colors.inkMuted}
              style={inputStyle(theme)}
            />
          )}
          {template?.affects_scoring ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("rules.templates.affectsScore")}
            </Text>
          ) : null}
        </>
      ) : null}

      <SectionLabel>{t("rules.edit.scope")}</SectionLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {SCOPES.map((scope) => (
          <Chip
            key={scope}
            label={t(`rules.scope.${scope}`)}
            selected={form.scope.includes(scope)}
            onPress={() => toggleScope(scope)}
            accessibilityLabel={t(`rules.scope.${scope}`)}
          />
        ))}
      </View>

      <ListRow
        title={t("rules.edit.active")}
        last
        accessibilityLabel={t("rules.edit.active")}
        value={form.is_active ? undefined : t("rules.edit.inactive")}
      />
      <Toggle
        value={form.is_active !== false}
        onValueChange={(on) => patch({ is_active: on })}
        accessibilityLabel={t("rules.edit.active")}
      />

      <ListRow
        title={t("rules.edit.related")}
        value={
          existingQuery.data?.related_ref_code ??
          (form.related_article_id ? t("rules.edit.relatedPick") : t("rules.edit.relatedNone"))
        }
        onPress={() => setRelatedOpen(true)}
        accessibilityLabel={t("rules.edit.related")}
        last
      />

      <BottomSheet
        visible={relatedOpen}
        title={t("rules.edit.relatedPick")}
        closeLabel={t("rules.edit.close")}
        onClose={() => setRelatedOpen(false)}
      >
        <TextInput
          accessibilityLabel={t("rules.search.fieldLabel")}
          value={relatedQ}
          onChangeText={setRelatedQ}
          placeholder={t("rules.search.placeholder")}
          placeholderTextColor={theme.colors.inkMuted}
          style={inputStyle(theme)}
        />
        <ListRow
          title={t("rules.edit.relatedNone")}
          onPress={() => {
            patch({ related_article_id: null });
            setRelatedOpen(false);
          }}
          last={officialHits.length === 0}
        />
        {officialHits.map((hit, i) => (
          <ListRow
            key={hit.id}
            title={hit.title}
            subtitle={hit.ref_code ?? undefined}
            onPress={() => {
              patch({ related_article_id: hit.id });
              setRelatedOpen(false);
            }}
            last={i === officialHits.length - 1}
          />
        ))}
      </BottomSheet>
    </ScrollScreen>
  );
}

function inputStyle(theme: ReturnType<typeof useTheme>) {
  return {
    fontFamily: fontFamily.regular,
    color: theme.colors.ink,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: theme.space[3],
    minHeight: theme.size.touchMin,
    borderWidth: 1,
    borderColor: theme.colors.line,
  };
}
