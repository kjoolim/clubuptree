import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import {
  dismissMediaReport,
  getMedia,
  hideMedia,
  listMediaReports,
  mediaDelete,
  mediaReadUrls,
  mediaReportReasons,
  reportMedia,
  unhideMedia,
  type MediaItem,
  type MediaReport,
  type MediaReportReason,
} from "../api";
import { MediaApiError, mediaErrorMessageKey } from "../errors";
import { peekMediaBlobUrl } from "../localBlobCache";
import { saveImageFromUrl } from "../saveImage";

/** SCR-421 미디어 뷰어 — 저장·신고·운영진 숨김 (FR-G05·G07, T-075) */
export function MediaViewerScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { clubs, activeClubId } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const [item, setItem] = useState<MediaItem | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [infoKey, setInfoKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reports, setReports] = useState<MediaReport[]>([]);

  const reload = useCallback(async () => {
    if (!id) return;
    const m = await getMedia(id);
    setItem(m);
    if (!m) {
      setErrorKey("errors.storage.notFound");
      return;
    }
    const local = peekMediaBlobUrl(m.id);
    if (local) {
      setUrl(local);
    } else {
      const urls = await mediaReadUrls({ mediaIds: [m.id], variant: "lg" });
      const signed = urls[m.id]?.url;
      if (signed && !signed.startsWith("memory://")) setUrl(signed);
      else setErrorKey("album.viewer.noPreview");
    }
    if (isAdmin && m.club_id) {
      const all = await listMediaReports(m.club_id, "open").catch(() => []);
      const hidden = await listMediaReports(m.club_id, "hidden").catch(() => []);
      setReports([...all, ...hidden].filter((r) => r.media_id === m.id));
    } else {
      setReports([]);
    }
  }, [id, isAdmin]);

  useEffect(() => {
    void reload().catch(() => setErrorKey("album.viewer.error"));
  }, [reload]);

  const canDelete =
    !!item && !!user && (isAdmin || item.uploader_id === user.id);
  const canReport =
    !!item &&
    !!user &&
    item.status === "ready" &&
    item.uploader_id !== user.id;
  const isHidden = item?.status === "hidden";

  const onSave = async () => {
    if (!url) return;
    const result = await saveImageFromUrl(url, `clubuptree-${item?.id ?? "photo"}.jpg`);
    if (result === "failed") setErrorKey("album.viewer.saveFailed");
  };

  const onDelete = async () => {
    if (!item || !canDelete) return;
    setBusy(true);
    try {
      await mediaDelete([item.id]);
      router.back();
    } catch (e) {
      const code = e instanceof MediaApiError ? e.code : "INTERNAL";
      setErrorKey(mediaErrorMessageKey(code));
    } finally {
      setBusy(false);
    }
  };

  const onReport = async (reason: MediaReportReason) => {
    if (!item || !canReport) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const res = await reportMedia(item.id, reason);
      setReportOpen(false);
      setInfoKey(
        res.created ? "album.viewer.reportDone" : "album.viewer.reportDuplicate",
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("VALIDATION") || msg.includes("P0001")) {
        setErrorKey("album.viewer.reportSelf");
      } else {
        setErrorKey("album.viewer.reportFailed");
      }
    } finally {
      setBusy(false);
    }
  };

  const onToggleHide = async () => {
    if (!item || !isAdmin) return;
    setBusy(true);
    setErrorKey(null);
    try {
      if (item.status === "hidden") await unhideMedia(item.id);
      else await hideMedia(item.id);
      await reload();
      setInfoKey(
        item.status === "hidden"
          ? "album.viewer.unhidden"
          : "album.viewer.hidden",
      );
    } catch {
      setErrorKey("album.viewer.hideFailed");
    } finally {
      setBusy(false);
    }
  };

  const onDismissReport = async (reportId: string) => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      await dismissMediaReport(reportId);
      await reload();
    } catch {
      setErrorKey("album.viewer.hideFailed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.ink }}>
      <ScreenHeader
        title={t("album.viewer.title")}
        leading={{
          kind: "close",
          label: t("album.a11y.close"),
          onPress: () => router.back(),
        }}
        trailing={
          canDelete
            ? {
                label: t("album.viewer.delete"),
                onPress: () => {
                  if (!busy) void onDelete();
                },
                accessibilityLabel: t("album.viewer.delete"),
              }
            : undefined
        }
      />
      {errorKey ? (
        <View style={{ padding: theme.space[4] }}>
          <Banner tone="danger" message={t(errorKey)} />
        </View>
      ) : null}
      {infoKey && !errorKey ? (
        <View style={{ padding: theme.space[4] }}>
          <Banner tone="info" message={t(infoKey)} />
        </View>
      ) : null}
      {isHidden ? (
        <View style={{ paddingHorizontal: theme.space[4], paddingBottom: theme.space[2] }}>
          <Text
            accessibilityRole="text"
            accessibilityLabel={t("album.viewer.hiddenBadge")}
            style={{ ...theme.text.caption, color: theme.colors.warning }}
          >
            {t("album.viewer.hiddenBadge")}
          </Text>
        </View>
      ) : null}
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        {url ? (
          <Image
            source={{ uri: url }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
            accessibilityLabel={t("album.a11y.photoTile")}
          />
        ) : (
          <ActivityIndicator color={theme.colors.onBrand} />
        )}
      </View>
      {isAdmin && reports.length > 0 ? (
        <View
          style={{
            maxHeight: 120,
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[2],
          }}
        >
          <Text
            style={{ ...theme.text.caption, color: theme.colors.onBrand, marginBottom: theme.space[1] }}
          >
            {t("album.viewer.reportsTitle", { n: reports.length })}
          </Text>
          <ScrollView>
            {reports.map((r) => (
              <View
                key={r.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  minHeight: theme.size.touchMin,
                  gap: theme.space[2],
                }}
              >
                <Text style={{ ...theme.text.caption, color: theme.colors.onBrand, flex: 1 }}>
                  {t(`album.viewer.reason.${r.reason}`, {
                    defaultValue: r.reason,
                  })}
                </Text>
                {r.status === "open" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("album.viewer.dismissReport")}
                    disabled={busy}
                    onPress={() => void onDismissReport(r.id)}
                    style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                  >
                    <Text style={{ ...theme.text.label, color: theme.colors.onBrand }}>
                      {t("album.viewer.dismissReport")}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
          flexWrap: "wrap",
          gap: theme.space[4],
          paddingBottom: Math.max(insets.bottom, theme.space[4]),
          paddingTop: theme.space[3],
          backgroundColor: theme.colors.ink,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("album.viewer.save")}
          disabled={!url || busy}
          onPress={() => void onSave()}
          style={{
            minHeight: theme.size.touchMin,
            paddingHorizontal: theme.space[4],
            justifyContent: "center",
          }}
        >
          <Text style={{ ...theme.text.label, color: theme.colors.onBrand }}>
            {t("album.viewer.save")}
          </Text>
        </Pressable>
        {canReport ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("album.viewer.report")}
            disabled={busy}
            onPress={() => setReportOpen(true)}
            style={{
              minHeight: theme.size.touchMin,
              paddingHorizontal: theme.space[4],
              justifyContent: "center",
            }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.onBrand }}>
              {t("album.viewer.report")}
            </Text>
          </Pressable>
        ) : null}
        {isAdmin ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isHidden ? t("album.viewer.unhide") : t("album.viewer.hide")
            }
            accessibilityState={{ selected: isHidden }}
            disabled={busy || (!isHidden && item?.status !== "ready")}
            onPress={() => void onToggleHide()}
            style={{
              minHeight: theme.size.touchMin,
              paddingHorizontal: theme.space[4],
              justifyContent: "center",
            }}
          >
            <Text style={{ ...theme.text.label, color: theme.colors.onBrand }}>
              {isHidden ? t("album.viewer.unhide") : t("album.viewer.hide")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <BottomSheet
        visible={reportOpen}
        title={t("album.viewer.reportTitle")}
        closeLabel={t("album.a11y.close")}
        onClose={() => setReportOpen(false)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("album.viewer.reportHint")}
        </Text>
        {mediaReportReasons.map((reason) => (
          <Pressable
            key={reason}
            accessibilityRole="button"
            accessibilityLabel={t(`album.viewer.reason.${reason}`)}
            disabled={busy}
            onPress={() => void onReport(reason)}
            style={{
              minHeight: theme.size.touchMin,
              justifyContent: "center",
              paddingHorizontal: theme.space[2],
              borderRadius: theme.radius.sm,
              backgroundColor: theme.colors.surfaceAlt,
            }}
          >
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
              {t(`album.viewer.reason.${reason}`)}
            </Text>
          </Pressable>
        ))}
      </BottomSheet>
    </View>
  );
}
