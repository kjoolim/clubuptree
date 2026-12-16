import { useTranslation } from "react-i18next";
import { Pressable, Text } from "react-native";

import { Badge } from "../../../ui/Badge";
import { BottomSheet } from "../../../ui/BottomSheet";
import { useTheme } from "../../../ui/theme";
import type { EventRsvpRosterMember } from "../../events/rsvpApi";

type Props = {
  visible: boolean;
  members: EventRsvpRosterMember[];
  busy?: boolean;
  onClose: () => void;
  onAdd: (memberId: string) => void;
};

/** SCR-206 조편성에서 미참석 활성 회원을 참석으로 넣기 (명부 포함) */
export function GroupAddMembersSheet({ visible, members, busy = false, onClose, onAdd }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <BottomSheet
      visible={visible}
      title={t("groups.addMemberTitle")}
      closeLabel={t("groups.addMemberClose")}
      onClose={onClose}
    >
      {members.length === 0 ? (
        <Text
          accessibilityRole="text"
          accessibilityLabel={t("groups.addMemberEmpty")}
          style={{ ...theme.text.body, color: theme.colors.inkMuted }}
        >
          {t("groups.addMemberEmpty")}
        </Text>
      ) : (
        members.map((m) => {
          const a11y = m.is_placeholder
            ? t("groups.addMemberPlaceholder", { name: m.name })
            : m.name;
          return (
            <Pressable
              key={m.user_id}
              accessibilityRole="button"
              accessibilityLabel={a11y}
              disabled={busy}
              onPress={() => onAdd(m.user_id)}
              style={{
                minHeight: theme.size.touchMin,
                flexDirection: "row",
                alignItems: "center",
                gap: theme.space[2],
                paddingHorizontal: theme.space[2],
              }}
            >
              <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>{m.name}</Text>
              {m.is_placeholder ? <Badge label={t("roster.badgeNotJoined")} /> : null}
            </Pressable>
          );
        })
      )}
    </BottomSheet>
  );
}
