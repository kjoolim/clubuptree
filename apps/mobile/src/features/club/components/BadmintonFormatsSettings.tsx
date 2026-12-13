import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { LineIcon } from "../../../ui/LineIcon";
import { useTheme } from "../../../ui/theme";
import {
  getBmSettings,
  updateBmSettings,
  type BmFormat,
  type BmSettings,
} from "../gradesApi";

const DEFAULT_FORMATS: BmFormat[] = [
  { id: "25x1", label: "25점 1게임", points: 25, games_to_win: 1, deuce_cap: 30 },
  { id: "21x3", label: "21점 3게임", points: 21, games_to_win: 2, deuce_cap: 30 },
];

/** SCR-424 배드민턴 경기 방식 목록 (FR-I01) — 클럽 설정 시트 */
export function BadmintonFormatsSettings({
  clubId,
  onError,
  onChange,
}: {
  clubId: string;
  onError: () => void;
  onChange?: (next: BmSettings) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [formats, setFormats] = useState<BmFormat[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getBmSettings(clubId)
      .then((s) => setFormats(s.bm_formats))
      .catch(onError);
  }, [clubId, onError]);

  async function toggle(format: BmFormat) {
    if (!formats || busy) return;
    const has = formats.some((f) => f.id === format.id);
    const next = has
      ? formats.filter((f) => f.id !== format.id)
      : [...formats, format];
    if (next.length < 1) return;
    setBusy(true);
    try {
      const saved = await updateBmSettings(clubId, { bm_formats: next });
      setFormats(saved.bm_formats);
      onChange?.(saved);
    } catch {
      onError();
    } finally {
      setBusy(false);
    }
  }

  if (!formats) return null;

  const catalog = DEFAULT_FORMATS.map((d) => formats.find((f) => f.id === d.id) ?? d);

  return (
    <View style={{ gap: theme.space[2] }} accessibilityRole="list">
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t("club.settings.bmFormats.hint")}
      </Text>
      {catalog.map((f, i) => {
        const checked = formats.some((x) => x.id === f.id);
        return (
          <Pressable
            key={f.id}
            accessibilityRole="checkbox"
            accessibilityLabel={f.label}
            accessibilityState={{ checked, disabled: busy }}
            disabled={busy}
            onPress={() => void toggle(f)}
            style={{
              minHeight: theme.size.touchMin,
              flexDirection: "row",
              alignItems: "center",
              gap: theme.space[3],
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: theme.colors.line,
            }}
          >
            <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>{f.label}</Text>
            {checked ? <LineIcon name="check" color={theme.colors.brand} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function bmFormatsSummary(
  formats: BmFormat[],
  emptyLabel: string,
  summary: (first: string, more: number) => string,
): string {
  const first = formats[0];
  if (!first) return emptyLabel;
  if (formats.length === 1) return first.label;
  return summary(first.label, formats.length - 1);
}
