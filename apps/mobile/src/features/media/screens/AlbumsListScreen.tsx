import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";

import { useAuth } from "../../../lib/auth/AuthContext";
import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { EmptyState } from "../../../ui/EmptyState";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { countAlbumMedia, createAlbum, listAlbums, type Album } from "../api";

type Row = Album & { images: number; videos: number };

/** SCR-419 앨범 목록 — FR-G01 */
export function AlbumsListScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { activeClubId } = useClubStore();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const albums = await listAlbums(activeClubId);
    const withCounts = await Promise.all(
      albums.map(async (a) => {
        const c = await countAlbumMedia(a.id);
        return { ...a, images: c.images, videos: c.videos };
      }),
    );
    setRows(withCounts);
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  const onCreate = async () => {
    if (!activeClubId || !user?.id) return;
    const trimmed = title.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const album = await createAlbum({
        clubId: activeClubId,
        title: trimmed,
        createdBy: user.id,
      });
      setCreating(false);
      setTitle("");
      router.push(`/album/${album.id}` as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("album.list.title")}
        leading={{
          kind: "back",
          label: t("album.a11y.back"),
          onPress: () => router.back(),
        }}
      />
      <FlatList
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[2],
          paddingBottom: 140,
          flexGrow: 1,
        }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          error ? <Banner tone="danger" message={t("album.list.error")} /> : undefined
        }
        ListEmptyComponent={
          <EmptyState
            message={t("album.list.empty")}
            actionLabel={t("album.list.create")}
            onAction={() => setCreating(true)}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("album.list.rowA11y", {
              title: item.title,
              images: item.images,
              videos: item.videos,
            })}
            onPress={() => router.push(`/album/${item.id}` as Href)}
            style={{
              minHeight: theme.size.touchMin,
              padding: theme.space[4],
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors.surface,
              gap: theme.space[1],
              ...theme.shadow.card,
            }}
          >
            <Text
              style={{
                ...theme.text.bodyStrong,
                fontFamily: fontFamily.semibold,
                color: theme.colors.ink,
              }}
            >
              {item.title}
            </Text>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("album.detail.counts", {
                photos: item.images,
                videos: item.videos,
              })}
            </Text>
          </Pressable>
        )}
      />
      {creating ? (
        <View
          style={{
            padding: theme.space[4],
            gap: theme.space[2],
            backgroundColor: theme.colors.surface,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line,
          }}
        >
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t("album.list.newTitle")}
          </Text>
          <TextInput
            accessibilityLabel={t("album.list.newTitle")}
            value={title}
            onChangeText={setTitle}
            maxLength={80}
            placeholder={t("album.list.newPlaceholder")}
            placeholderTextColor={theme.colors.inkMuted}
            style={{
              minHeight: theme.size.touchMin,
              borderWidth: 1,
              borderColor: theme.colors.lineStrong,
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.space[3],
              ...theme.text.body,
              color: theme.colors.ink,
              backgroundColor: theme.colors.bg,
            }}
          />
          <BottomActionBar
            actions={[
              {
                label: t("album.list.cancel"),
                onPress: () => {
                  setCreating(false);
                  setTitle("");
                },
                variant: "secondary",
              },
              {
                label: t("album.list.create"),
                onPress: () => void onCreate(),
                variant: "primary",
                disabled: busy || !title.trim(),
              },
            ]}
          />
        </View>
      ) : (
        <BottomActionBar
          actions={[
            {
              label: t("album.list.create"),
              onPress: () => setCreating(true),
              variant: "primary",
            },
          ]}
        />
      )}
    </View>
  );
}
