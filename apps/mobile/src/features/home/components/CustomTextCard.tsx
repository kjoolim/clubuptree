import { useTranslation } from "react-i18next";
import { Text } from "react-native";

import { Card } from "../../../ui/Card";
import { useTheme } from "../../../ui/theme";

type Props = { text: string };

/** SCR-101 custom_text — 본문 있을 때만 (02_IA §5) */
export function CustomTextCard({ text }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const body = text.trim();
  if (!body) return null;

  return (
    <Card accessibilityLabel={t("homeBlock.custom_text")}>
      <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{body}</Text>
    </Card>
  );
}
