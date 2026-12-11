import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { useTheme } from "../../../ui/theme";
import {
  addGolfVenue,
  GolfContribFailed,
  type GolfContribError,
  type GolfVenue,
  type GolfVenueKind,
} from "../api";
import { FormField, useInputStyle } from "./formParts";

const NAME_MAX = 60;
const REGION_MAX = 20;

type Props = {
  initialName: string;
  initialKind: GolfVenueKind;
  onBack: () => void;
  onAdded: (venue: GolfVenue) => void;
  /** 이미 있는 골프장(DUPLICATE)일 때 검색으로 돌아가 그 이름을 찾는다 */
  onFindExisting: (name: string) => void;
};

/** SCR-438a '직접 추가하기' (운영진, FR-B29 ③): 이름·지역·홀 수 → 확인 전 골프장 */
export function AddVenueView({ initialName, initialKind, onBack, onAdded, onFindExisting }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const input = useInputStyle();
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState<GolfVenueKind>(initialKind);
  const [sido, setSido] = useState("");
  const [sigungu, setSigungu] = useState("");
  const [holes, setHoles] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<GolfContribError | null>(null);

  const holesNum = Number(holes);
  const ready =
    name.trim().length > 0 &&
    sido.trim().length > 0 &&
    (kind === "screen" || (Number.isInteger(holesNum) && holesNum >= 1 && holesNum <= 99));

  async function submit() {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    try {
      onAdded(
        await addGolfVenue({
          name,
          kind,
          sido,
          sigungu,
          holesTotal: kind === "field" ? holesNum : null,
        }),
      );
    } catch (e) {
      setError(e instanceof GolfContribFailed ? e.kind : "failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("courseEdit.addVenueTitle")}
        leading={{ kind: "back", label: t("courseEdit.back"), onPress: onBack }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
      >
        {error ? (
          <View style={{ gap: theme.space[2] }}>
            <Banner tone="danger" message={t(`courseEdit.errors.${error}`)} />
            {error === "duplicate" ? (
              <Button
                label={t("courseEdit.addVenue.findExisting")}
                variant="secondary"
                onPress={() => onFindExisting(name.trim())}
              />
            ) : null}
          </View>
        ) : null}
        <FormField label={t("courseEdit.addVenue.name")}>
          <TextInput
            value={name}
            onChangeText={setName}
            accessibilityLabel={t("courseEdit.addVenue.name")}
            maxLength={NAME_MAX}
            style={input.base}
          />
        </FormField>
        <View style={{ flexDirection: "row", gap: theme.space[2] }}>
          {(["field", "screen"] as const).map((k) => (
            <Chip
              key={k}
              label={t(`golfVenues.kind.${k}`)}
              selected={kind === k}
              onPress={() => setKind(k)}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: theme.space[3] }}>
          <View style={{ flex: 1 }}>
            <FormField label={t("courseEdit.addVenue.sido")}>
              <TextInput
                value={sido}
                onChangeText={setSido}
                accessibilityLabel={t("courseEdit.addVenue.sido")}
                placeholder={t("courseEdit.addVenue.sidoPlaceholder")}
                placeholderTextColor={theme.colors.inkMuted}
                maxLength={REGION_MAX}
                style={input.base}
              />
            </FormField>
          </View>
          <View style={{ flex: 1 }}>
            <FormField label={t("courseEdit.addVenue.sigungu")}>
              <TextInput
                value={sigungu}
                onChangeText={setSigungu}
                accessibilityLabel={t("courseEdit.addVenue.sigungu")}
                placeholder={t("courseEdit.addVenue.sigunguPlaceholder")}
                placeholderTextColor={theme.colors.inkMuted}
                maxLength={REGION_MAX}
                style={input.base}
              />
            </FormField>
          </View>
        </View>
        {kind === "field" ? (
          <FormField label={t("courseEdit.addVenue.holes")}>
            <TextInput
              value={holes}
              onChangeText={(v) => setHoles(v.replace(/\D/g, ""))}
              accessibilityLabel={t("courseEdit.addVenue.holes")}
              keyboardType="number-pad"
              maxLength={2}
              style={input.base}
            />
          </FormField>
        ) : null}
        <Banner tone="info" message={t("courseEdit.addVenue.hint")} />
      </ScrollView>
      <BottomActionBar
        actions={[
          {
            label: t("courseEdit.addVenue.submit"),
            onPress: () => void submit(),
            disabled: !ready || saving,
          },
        ]}
      />
    </View>
  );
}
