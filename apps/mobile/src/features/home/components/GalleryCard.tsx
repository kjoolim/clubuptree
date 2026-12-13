import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, Pressable, Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { SectionLabel } from "../../../ui/SectionLabel";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { listRecentClubMedia, mediaReadUrls } from "../../media/api";
import { peekMediaBlobUrl } from "../../media/localBlobCache";

/** SCR-101 gallery — T-072: 최근 사진 또는 빈 상태 CTA (02_IA §5) */
export function GalleryCard() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [thumbs, setThumbs] = useState<{ id: string; url: string }[]>([]);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const rows = await listRecentClubMedia(activeClubId, 6);
    if (rows.length === 0) {
      setThumbs([]);
      return;
    }
    const urls = await mediaReadUrls({
      mediaIds: rows.map((r) => r.id),
      variant: "th",
    }).catch(() => ({} as Record<string, { url: string }>));
    const next: { id: string; url: string }[] = [];
    for (const r of rows) {
      const signed = urls[r.id]?.url;
      const url =
        signed && !signed.startsWith("memory://")
          ? signed
          : peekMediaBlobUrl(r.id);
      if (url) next.push({ id: r.id, url });
    }
    setThumbs(next);
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setThumbs([]));
  }, [reload]);

  const openAlbums = () => router.push("/albums" as Href);
  const openFirstAlbumPhoto = (mediaId: string) =>
    router.push(`/media/${mediaId}` as Href);

  return (
    <Card accessibilityLabel={t("homeBlock.gallery")}>
      <View style={{ gap: theme.space[2] }}>
        <SectionLabel tone="strong" accessibilityLabel={t("homeBlock.gallery")}>
          {t("homeBlock.gallery")}
        </SectionLabel>
        {thumbs.length === 0 ? (
          <>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t("homeBlock.gallery_empty")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("homeBlock.gallery_upload")}
              onPress={openAlbums}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  ...theme.text.label,
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.brandText,
                }}
              >
                {t("homeBlock.gallery_upload")}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {thumbs.map((th) => (
                <Pressable
                  key={th.id}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={t("album.a11y.photoTile")}
                  onPress={() => openFirstAlbumPhoto(th.id)}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: theme.radius.sm,
                    overflow: "hidden",
                    backgroundColor: theme.colors.surfaceAlt,
                  }}
                >
                  <Image source={{ uri: th.url }} style={{ width: 72, height: 72 }} />
                </Pressable>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("homeBlock.gallery_open")}
              onPress={openAlbums}
              style={{
                minHeight: theme.size.touchMin,
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  ...theme.text.label,
                  fontFamily: fontFamily.semibold,
                  color: theme.colors.brandText,
                }}
              >
                {t("homeBlock.gallery_open")}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </Card>
  );
}
