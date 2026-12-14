import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { imagePicker } from "../../../lib/platform";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { ProgressBar } from "../../../ui/ProgressBar";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import {
  countAlbumMedia,
  getAlbum,
  getStorageUsage,
  listAlbumMedia,
  mediaReadUrls,
  type Album,
  type MediaItem,
  type StorageUsage,
} from "../api";
import { StorageQuotaBanner } from "../components/StorageQuotaBanner";
import { MediaApiError, mediaErrorMessageKey } from "../errors";
import { formatBytes, formatDurationMs, usagePercent } from "../format";
import { peekMediaBlobUrl } from "../localBlobCache";
import {
  prepareImages,
  uploadPreparedBatch,
  type PreparedFile,
  type UploadProgress,
} from "../upload";

const COLS = 3;

/** SCR-420 앨범 상세·업로드 — FR-G01~G08, FLOW-10, 목업 Album */
export function AlbumDetailScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { activeClubId, clubs } = useClubStore();
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === "owner" || club?.role === "admin";

  const [album, setAlbum] = useState<Album | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [counts, setCounts] = useState({ images: 0, videos: 0 });
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [failedPrep, setFailedPrep] = useState<PreparedFile[]>([]);
  const [pendingOverlay, setPendingOverlay] = useState(0);

  const gap = theme.space[2];
  const pad = theme.space[4];
  const cell = Math.floor((width - pad * 2 - gap * (COLS - 1)) / COLS);

  const quotaFull = useMemo(() => {
    if (!usage) return false;
    return usagePercent(usage.used_bytes, usage.reserved_bytes, usage.quota_bytes) >= 100;
  }, [usage]);

  const reload = useCallback(async () => {
    if (!id) return;
    const a = await getAlbum(id);
    setAlbum(a);
    if (!a) return;
    const [media, c, u] = await Promise.all([
      listAlbumMedia(id, { includeHidden: isAdmin }),
      countAlbumMedia(id),
      a.club_id ? getStorageUsage(a.club_id).catch(() => null) : Promise.resolve(null),
    ]);
    setItems(media);
    setCounts(c);
    setUsage(isAdmin ? u : null);
    const ids = media.map((m) => m.id);
    const urls: Record<string, { url: string; expires_at: string }> = await mediaReadUrls({
      mediaIds: ids,
      variant: "th",
    }).catch(() => ({}));
    const next: Record<string, string> = {};
    for (const mid of ids) {
      const signed = urls[mid]?.url;
      if (signed && !signed.startsWith("memory://")) next[mid] = signed;
      else {
        const local = peekMediaBlobUrl(mid);
        if (local) next[mid] = local;
      }
    }
    setThumbs(next);
  }, [id, isAdmin]);

  useEffect(() => {
    setLoading(true);
    void reload()
      .catch(() => setErrorKey("album.detail.error"))
      .finally(() => setLoading(false));
  }, [reload]);

  const runUpload = async (prep: PreparedFile[]) => {
    if (!album || prep.length === 0) return;
    setUploading(true);
    setErrorKey(null);
    setPendingOverlay(prep.length);
    setFailedPrep([]);
    try {
      const result = await uploadPreparedBatch({
        clubId: album.club_id,
        albumId: album.id,
        files: prep,
        onProgress: setProgress,
        idempotencyKey: crypto.randomUUID(),
      });
      if (result.failedClientIds.length > 0 || result.rejected.length > 0) {
        const failed = prep.filter((p) => result.failedClientIds.includes(p.clientId));
        setFailedPrep(failed);
        if (result.rejected[0]) {
          setErrorKey(mediaErrorMessageKey(result.rejected[0].code));
        } else {
          setErrorKey("errors.storage.network");
        }
      } else {
        setProgress(null);
      }
      await reload();
    } catch (e) {
      const code = e instanceof MediaApiError ? e.code : "NETWORK";
      setErrorKey(mediaErrorMessageKey(code));
      setFailedPrep(prep);
      // init 단계 네트워크 실패 시 onProgress가 안 불려 progress가 null → 재시도 UI가 안 보임
      setProgress((prev) =>
        prev ?? {
          done: 0,
          total: prep.length,
          failed: prep.length,
          compressedBytes: prep.reduce((s, f) => s + f.variants.lg + f.variants.th, 0),
        },
      );
    } finally {
      setUploading(false);
      setPendingOverlay(0);
    }
  };

  const onPick = async () => {
    if (quotaFull) {
      setErrorKey(
        isAdmin ? "errors.storage.quotaExceeded" : "errors.storage.quotaExceededMember",
      );
      return;
    }
    try {
      const picked = await imagePicker.pickImages(30);
      if (picked.length === 0) return;
      const prep = await prepareImages(picked);
      await runUpload(prep);
    } catch (e) {
      const code = e instanceof MediaApiError ? e.code : "INTERNAL";
      setErrorKey(mediaErrorMessageKey(code));
    }
  };

  const subtitle = t("album.detail.counts", {
    photos: counts.images,
    videos: counts.videos,
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={album?.title ?? t("album.detail.titleFallback")}
        subtitle={album ? subtitle : undefined}
        leading={{
          kind: "back",
          label: t("album.a11y.back"),
          onPress: () => router.back(),
        }}
      />

      <ScrollView
        contentContainerStyle={{
          padding: pad,
          gap: theme.space[3],
          paddingBottom: 120 + insets.bottom,
        }}
      >
        {errorKey ? (
          <Banner tone="danger" message={t(errorKey)} />
        ) : null}

        {isAdmin && usage ? (
          <StorageQuotaBanner
            usage={usage}
            onPlans={() => router.push("/storage")}
          />
        ) : null}

        {(uploading && progress) || failedPrep.length > 0 ? (
          <View
            accessibilityLiveRegion="polite"
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.lg,
              padding: theme.space[3],
              gap: theme.space[2],
              ...theme.shadow.card,
            }}
          >
            {progress ? (
              <>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                  }}
                >
                  <Text
                    style={{
                      ...theme.text.label,
                      fontFamily: fontFamily.semibold,
                      color: theme.colors.ink,
                    }}
                  >
                    {t("album.uploading", {
                      done: progress.done,
                      total: progress.total,
                    })}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t("album.compressed", {
                      size: formatBytes(progress.compressedBytes, i18n.language),
                    })}
                  </Text>
                </View>
                <ProgressBar
                  value={progress.total ? progress.done / progress.total : 0}
                  tone="brand"
                  accessibilityLabel={t("album.uploading", {
                    done: progress.done,
                    total: progress.total,
                  })}
                />
              </>
            ) : null}
            {failedPrep.length > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: theme.space[2],
                }}
              >
                <Text style={{ ...theme.text.caption, color: theme.colors.danger, flex: 1 }}>
                  {t("album.failed", { n: failedPrep.length })}
                </Text>
                <Button
                  label={t("album.retry")}
                  variant="secondary"
                  size="md"
                  onPress={() => void runUpload(failedPrep)}
                  accessibilityLabel={t("album.retry")}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {loading ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} width={cell} height={cell} />
            ))}
          </View>
        ) : items.length === 0 && pendingOverlay === 0 ? (
          <View style={{ paddingVertical: theme.space[8], alignItems: "center", gap: theme.space[4] }}>
            <Text
              style={{ ...theme.text.body, color: theme.colors.inkMuted, textAlign: "center" }}
            >
              {t("album.detail.empty")}
            </Text>
            <Button
              label={t("album.detail.firstUpload")}
              onPress={() => void onPick()}
              disabled={quotaFull || uploading}
              accessibilityLabel={t("album.detail.firstUpload")}
            />
          </View>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
            {items.map((item) => {
              const uri = thumbs[item.id];
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={
                    item.kind === "video"
                      ? t("album.a11y.videoTile", {
                          duration: formatDurationMs(item.duration_ms ?? 0),
                        })
                      : t("album.a11y.photoTile")
                  }
                      onPress={() => router.push(`/media/${item.id}`)}
                  style={{
                    width: cell,
                    height: cell,
                    borderRadius: theme.radius.sm,
                    backgroundColor: theme.colors.surfaceAlt,
                    overflow: "hidden",
                  }}
                >
                  {uri ? (
                    <Image
                      source={{ uri }}
                      style={{ width: cell, height: cell }}
                      accessibilityIgnoresInvertColors
                    />
                  ) : (
                    <View
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ActivityIndicator color={theme.colors.brand} />
                    </View>
                  )}
                  {item.kind === "video" && item.duration_ms != null ? (
                    <View
                      style={{
                        position: "absolute",
                        right: theme.space[1],
                        bottom: theme.space[1],
                        paddingHorizontal: theme.space[1],
                        borderRadius: theme.radius.pill,
                        backgroundColor: theme.colors.ink,
                      }}
                    >
                      <Text style={{ ...theme.text.caption, color: theme.colors.onBrand }}>
                        {formatDurationMs(item.duration_ms)}
                      </Text>
                    </View>
                  ) : null}
                  {item.status === "hidden" ? (
                    <View
                      style={{
                        position: "absolute",
                        left: theme.space[1],
                        top: theme.space[1],
                        paddingHorizontal: theme.space[1],
                        borderRadius: theme.radius.sm,
                        backgroundColor: theme.colors.ink,
                      }}
                    >
                      <Text
                        accessibilityLabel={t("album.viewer.hiddenBadge")}
                        style={{ ...theme.text.caption, color: theme.colors.onBrand }}
                      >
                        {t("album.viewer.hiddenBadge")}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
            {Array.from({ length: pendingOverlay }).map((_, i) => (
              <View
                key={`up-${i}`}
                style={{
                  width: cell,
                  height: cell,
                  borderRadius: theme.radius.sm,
                  backgroundColor: theme.colors.surfaceAlt,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: theme.radius.sm,
                    backgroundColor: theme.colors.bg,
                    opacity: 0.7,
                  }}
                />
                <Text
                  style={{
                    ...theme.text.caption,
                    fontFamily: fontFamily.semibold,
                    color: theme.colors.ink,
                  }}
                >
                  {t("album.tileUploading")}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {items.length > 0 || uploading ? (
        <View
          style={{
            position: "absolute",
            left: pad,
            right: pad,
            bottom: Math.max(insets.bottom, theme.space[4]),
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("album.uploadCta")}
            accessibilityState={{ disabled: quotaFull || uploading }}
            disabled={quotaFull || uploading}
            onPress={() => void onPick()}
            style={{
              height: theme.size.buttonLg,
              borderRadius: theme.radius.lg,
              backgroundColor:
                quotaFull || uploading ? theme.colors.lineStrong : theme.colors.brand,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: theme.space[2],
              ...theme.shadow.float,
            }}
          >
            <LineIcon name="plus" color={theme.colors.onBrand} />
            <Text
              style={{
                ...theme.text.bodyStrong,
                fontFamily: fontFamily.bold,
                color: theme.colors.onBrand,
              }}
            >
              {t("album.uploadCta")}
            </Text>
          </Pressable>
          {quotaFull ? (
            <Text
              style={{
                ...theme.text.caption,
                color: theme.colors.inkMuted,
                textAlign: "center",
                marginTop: theme.space[2],
              }}
            >
              {t(
                isAdmin
                  ? "errors.storage.quotaExceeded"
                  : "errors.storage.quotaExceededMember",
              )}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
