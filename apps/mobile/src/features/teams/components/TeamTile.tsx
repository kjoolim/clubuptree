import { useRef } from "react";
import { Animated, PanResponder, Pressable, Text, View } from "react-native";

import { dragHandleStyle } from "../../../lib/platform/dragHandle";
import { Badge } from "../../../ui/Badge";
import { LineIcon } from "../../../ui/LineIcon";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";

/** 이보다 덜 움직이고 놓으면 끌기가 아니라 탭으로 본다 */
const TAP_SLOP = 6;

type Props = {
  name: string;
  /** "1,618" 또는 "배치 중" */
  rating: string;
  notJoinedLabel?: string;
  accessibilityLabel: string;
  selected: boolean;
  /** 팀 안 칸은 연한 바탕 + 손잡이, 안 정한 회원 칸은 흰 바탕 (목업 Teams) */
  inTeam: boolean;
  /** 편짜기 권한이 있을 때만 끌고 탭할 수 있다 */
  editable: boolean;
  onPress: () => void;
  onDragStart: () => void;
  onDragMove: (x: number, y: number) => void;
  /** 놓은 화면 좌표, 취소되면 null */
  onDragEnd: (point: { x: number; y: number } | null) => void;
};

/** SCR-205 회원 칸. 손잡이(⠿)를 끌어 다른 팀이나 "아직 안 정한 회원"에 놓는다. 탭 배정은 접근성 경로로 남긴다 */
export function TeamTile(props: Props) {
  const theme = useTheme();
  const pan = useRef(new Animated.ValueXY()).current;
  const latest = useRef(props);
  latest.current = props;

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.editable,
      onMoveShouldSetPanResponder: () => latest.current.editable,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => latest.current.onDragStart(),
      onPanResponderMove: (_, g) => {
        pan.setValue({ x: g.dx, y: g.dy });
        latest.current.onDragMove(g.moveX, g.moveY);
      },
      onPanResponderRelease: (_, g) => {
        pan.setValue({ x: 0, y: 0 });
        if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) {
          latest.current.onDragEnd(null);
          latest.current.onPress();
          return;
        }
        latest.current.onDragEnd({ x: g.moveX, y: g.moveY });
      },
      onPanResponderTerminate: () => {
        pan.setValue({ x: 0, y: 0 });
        latest.current.onDragEnd(null);
      },
    }),
  ).current;

  const { name, rating, selected, inTeam, editable, notJoinedLabel } = props;
  return (
    <Animated.View style={{ flex: 1, transform: pan.getTranslateTransform() }}>
      <View
        style={{
          minHeight: theme.size.touchMin,
          flexDirection: "row",
          alignItems: "center",
          borderRadius: theme.radius.sm,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? theme.colors.brand : theme.colors.line,
          backgroundColor: selected
            ? theme.colors.brandSoft
            : inTeam
              ? theme.colors.bg
              : theme.colors.surface,
        }}
      >
        {editable ? (
          <View
            {...responder.panHandlers}
            style={{
              alignSelf: "stretch",
              justifyContent: "center",
              paddingLeft: theme.space[2],
              paddingRight: theme.space[1],
              ...dragHandleStyle,
            }}
          >
            <LineIcon
              name="grip"
              color={theme.colors.lineStrong}
              size={theme.text.caption.fontSize}
            />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.accessibilityLabel}
          accessibilityState={{ selected, disabled: !editable }}
          // react-native-web 0.21은 accessibilityState를 DOM에 옮기지 않는다. 목업 Teams의 aria-pressed를 직접 넘긴다
          {...{ "aria-pressed": selected }}
          disabled={!editable}
          onPress={props.onPress}
          style={{
            flex: 1,
            alignSelf: "stretch",
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[1],
            paddingLeft: editable ? 0 : theme.space[3],
            paddingRight: theme.space[2],
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              ...theme.text.label,
              fontFamily: selected ? fontFamily.bold : fontFamily.semibold,
              color: theme.colors.ink,
              flexShrink: 1,
            }}
          >
            {name}
          </Text>
          {notJoinedLabel ? <Badge label={notJoinedLabel} variant="warning-soft" /> : null}
          <Text
            style={{
              ...theme.text.caption,
              color: theme.colors.inkMuted,
              marginLeft: "auto",
              fontVariant: ["tabular-nums"],
            }}
          >
            {rating}
          </Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}
