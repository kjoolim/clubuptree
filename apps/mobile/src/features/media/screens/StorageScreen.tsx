import type { Href } from "expo-router";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { ProgressBar } from "../../../ui/ProgressBar";
import { ScrollScreen } from "../../../ui/ScrollScreen";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import {
  getStorageDashboard,
  listMediaReports,
  mediaDelete,
  type MediaReport,
  type StorageDashboard,
} from "../api";
import { formatBytes } from "../format";

/**
 * SCR-422 저장 공간 — 사용량 게이지·앨범별·큰 파일 정리 (FR-G12, FLOW-11).
 * T-075: 열린 미디어 신고 목록(신고자 포함, 운영진 전용).
 * Brass(accent) 금지. 화면당 primary 버튼 1개(플랜 보기).
 */
export function StorageScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { clubs, activeClubId } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const [dash, setDash] = useState<StorageDashboard | null>(null);
  const [reports, setReports] = useState<MediaReport[]>([]);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId || !isAdmin) {
      setDash(null);
      setReports([]);
      return;
    }
    const [d, openReports] = await Promise.all([
      getStorageDashboard(activeClubId),
      listMediaReports(activeClubId, "open").catch(() => [] as MediaReport[]),
    ]);
    setDash(d);
    setReports(openReports);
  }, [activeClubId, isAdmin]);

  useEffect(() => {
    setError(false);
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onCleanup(mediaId: string) {
    if (busyId) return;
    setBusyId(mediaId);
    setMessage(null);
    setError(false);
    try {
      await mediaDelete([mediaId]);
      setMessage(t("storage.cleaned"));
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t("storage.title")}
        backLabel={t("me.back")}
        fallbackHref={"/albums" as Href}
      >
        <Banner tone="info" message={t("storage.adminOnly")} />
      </ScrollScreen>
    );
  }

  const pct = dash?.usage_pct ?? 0;
  const gaugeTone = pct >= 100 ? "danger" : pct >= 80 ? "warning" : "brand";

  return (
    <ScrollScreen
      title={t("storage.title")}
      backLabel={t("me.back")}
      fallbackHref={"/albums" as Href}
      contentContainerStyle={{ gap: theme.space[4] }}
    >
      {error ? <Banner tone="danger" message={t("storage.error")} /> : null}
      {message ? <Banner tone="info" message={message} /> : null}

      {dash ? (
        <View
          accessible
          accessibilityRole="summary"
          accessibilityLabel={t("storage.gaugeA11y", { pct })}
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.lg,
            padding: theme.space[4],
            gap: theme.space[3],
            ...theme.shadow.card,
          }}
        >
          <Text
            style={{
              ...theme.text.title,
              fontFamily: fontFamily.semibold,
              color: theme.colors.ink,
            }}
          >
            {t("storage.usageTitle")}
          </Text>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
            {t("storage.pctUsed", { pct })}
          </Text>
          <ProgressBar value={Math.min(1, pct / 100)} tone={gaugeTone} />
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("storage.usageDetail", {
              used: formatBytes(
                dash.used_bytes + dash.reserved_bytes,
                i18n.language,
              ),
              quota: formatBytes(dash.quota_bytes, i18n.language),
              files: dash.file_count,
            })}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("storage.planLabel", { plan: t(`storage.plans.${dash.plan_code}`, {
              defaultValue: dash.plan_code,
            }) })}
          </Text>
          <Button
            label={t("storage.viewPlans")}
            variant="primary"
            onPress={() => router.push("/storage/plans" as Href)}
            accessibilityLabel={t("storage.viewPlans")}
          />
        </View>
      ) : null}

      {reports.length > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.ink,
            }}
            accessibilityRole="header"
          >
            {t("storage.reportsTitle", { n: reports.length })}
          </Text>
          {reports.map((r) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={t("storage.reportRowA11y", {
                reason: t(`album.viewer.reason.${r.reason}`, {
                  defaultValue: r.reason,
                }),
              })}
              onPress={() => router.push(`/media/${r.media_id}` as Href)}
              style={{
                minHeight: 48,
                justifyContent: "center",
                paddingVertical: theme.space[2],
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.lineSoft,
              }}
            >
              <Text
                style={{
                  ...theme.text.body,
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.ink,
                }}
              >
                {t(`album.viewer.reason.${r.reason}`, {
                  defaultValue: r.reason,
                })}
              </Text>
              <Text
                style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
              >
                {t("storage.reportOpen")}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {dash && dash.albums.length > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.ink,
            }}
          >
            {t("storage.byAlbum")}
          </Text>
          {dash.albums.map((a) => (
            <Pressable
              key={a.album_id}
              accessibilityRole="button"
              accessibilityLabel={t("storage.albumRowA11y", {
                title: a.title,
                used: formatBytes(a.bytes, i18n.language),
              })}
              onPress={() => router.push(`/album/${a.album_id}` as Href)}
              style={{
                minHeight: 48,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: theme.space[2],
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.lineSoft,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{
                    ...theme.text.body,
                    fontFamily: fontFamily.semibold,
                    color: theme.colors.ink,
                  }}
                >
                  {a.title}
                </Text>
                <Text
                  style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
                >
                  {t("storage.albumMeta", {
                    files: a.file_count,
                    used: formatBytes(a.bytes, i18n.language),
                  })}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {dash ? (
        <View style={{ gap: theme.space[2] }}>
          <Text
            style={{
              ...theme.text.label,
              fontFamily: fontFamily.semibold,
              color: theme.colors.ink,
            }}
          >
            {t("storage.largeFiles")}
          </Text>
          {dash.large_media.length === 0 ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t("storage.largeEmpty")}
            </Text>
          ) : (
            dash.large_media.map((m) => (
              <View
                key={m.media_id}
                style={{
                  minHeight: 48,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.space[3],
                  paddingVertical: theme.space[2],
                  borderBottomWidth: 1,
                  borderBottomColor: theme.colors.lineSoft,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      ...theme.text.body,
                      fontFamily: fontFamily.semibold,
                      color: theme.colors.ink,
                    }}
                  >
                    {m.album_title ?? t("storage.unknownAlbum")}
                  </Text>
                  <Text
                    style={{
                      ...theme.text.caption,
                      color: theme.colors.inkMuted,
                    }}
                  >
                    {t("storage.largeMeta", {
                      kind: t(`storage.kind.${m.kind}`),
                      size: formatBytes(m.total_bytes, i18n.language),
                    })}
                  </Text>
                </View>
                <Button
                  label={t("storage.cleanup")}
                  variant="secondary"
                  size="md"
                  disabled={busyId === m.media_id}
                  onPress={() => void onCleanup(m.media_id)}
                  accessibilityLabel={t("storage.cleanupA11y", {
                    size: formatBytes(m.total_bytes, i18n.language),
                  })}
                />
              </View>
            ))
          )}
        </View>
      ) : null}
    </ScrollScreen>
  );
}
