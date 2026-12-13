import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getMedia, mediaDelete, mediaReadUrls, type MediaItem } from "../api";
import { MediaApiError, mediaErrorMessageKey } from "../errors";
import { peekMediaBlobUrl } from "../localBlobCache";
import { saveImageFromUrl } from "../saveImage";

/** SCR-421 미디어 뷰어 — 저장·삭제(신고는 T-075) */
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
  const [busy, setBusy] = useState(false);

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
      return;
    }
    const urls = await mediaReadUrls({ mediaIds: [m.id], variant: "lg" });
    const signed = urls[m.id]?.url;
    if (signed && !signed.startsWith("memory://")) setUrl(signed);
    else setErrorKey("album.viewer.noPreview");
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setErrorKey("album.viewer.error"));
  }, [reload]);

  const canDelete =
    !!item && !!user && (isAdmin || item.uploader_id === user.id);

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
      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("album.viewer.reportSoon")}
          onPress={() => setErrorKey("album.viewer.reportSoon")}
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
      </View>
    </View>
  );
}
