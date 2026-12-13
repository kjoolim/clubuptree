import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { useTheme } from "./theme";

type Shape =
  | { d: string }
  | { cx: number; cy: number; r: number }
  | { x: number; y: number; width: number; height: number; rx: number };

/** 목업 .dc.html의 24×24 선 아이콘 경로 그대로 (EventDetail·Main·Record·Ranking·Rules) */
const ICONS = {
  calendar: [{ x: 3, y: 5, width: 18, height: 16, rx: 2 }, { d: "M16 3v4M8 3v4M3 10h18" }],
  pin: [{ d: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" }, { cx: 12, cy: 10, r: 2.5 }],
  clock: [{ cx: 12, cy: 12, r: 9 }, { d: "M12 7v5l3 2" }],
  person: [{ cx: 9, cy: 8, r: 3.5 }, { d: "M2.5 20a6.5 6.5 0 0 1 13 0" }],
  share: [
    { cx: 18, cy: 5, r: 3 },
    { cx: 6, cy: 12, r: 3 },
    { cx: 18, cy: 19, r: 3 },
    { d: "M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" },
  ],
  check: [{ d: "M5 12l5 5L20 7" }],
  plus: [{ d: "M12 5v14M5 12h14" }],
  chevronLeft: [{ d: "M15 18l-6-6 6-6" }],
  chevronRight: [{ d: "M9 6l6 6-6 6" }],
  /** 로고 마크 (목업 Login·Landing) */
  arrowUp: [{ d: "M12 19V5M5 12l7-7 7 7" }],
  link: [{ d: "M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" }],
  grip: [
    { cx: 8, cy: 6, r: 2 },
    { cx: 16, cy: 6, r: 2 },
    { cx: 8, cy: 12, r: 2 },
    { cx: 16, cy: 12, r: 2 },
    { cx: 8, cy: 18, r: 2 },
    { cx: 16, cy: 18, r: 2 },
  ],
  chevronDown: [{ d: "M6 9l6 6 6-6" }],
  chevronUp: [{ d: "M6 15l6-6 6 6" }],
  close: [{ d: "M6 6l12 12M18 6L6 18" }],
  bell: [
    { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" },
    { d: "M10.3 21a1.94 1.94 0 0 0 3.4 0" },
  ],
  home: [{ d: "M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" }],
  record: [{ d: "M12 20h9" }, { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" }],
  rank: [
    { d: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" },
    { d: "M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" },
  ],
  club: [
    { cx: 9, cy: 8, r: 3.5 },
    { d: "M2.5 20a6.5 6.5 0 0 1 13 0" },
    { d: "M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" },
  ],
  /** 목업 Rules 검색 돋보기 */
  search: [{ cx: 11, cy: 11, r: 7 }, { d: "M20 20l-3.5-3.5" }],
  /** 목업 Rules 회칙 문서 */
  document: [{ d: "M4 4h12l4 4v12H4z" }, { d: "M8 12h8M8 16h5" }],
} satisfies Record<string, Shape[]>;

/** 선택된 하단 탭: 목업은 채운 모양에서 보조 선(밑줄·손잡이·두 번째 사람)을 뺀다 */
const FILLED: Partial<Record<LineIconName, Shape[]>> = {
  home: ICONS.home,
  record: [ICONS.record[1]!],
  rank: [ICONS.rank[0]!],
  club: ICONS.club.slice(0, 2),
};

/** 선 없이 채우기만 하는 아이콘 (목업 Teams 끌기 손잡이) */
const SOLID: Partial<Record<LineIconName, true>> = { grip: true };

/** 목업 EventDetail 응답 체크는 2.5, 나머지는 2 */
const STROKE: Partial<Record<LineIconName, number>> = { check: 2.5 };

export type LineIconName = keyof typeof ICONS;

/** 목업의 선 아이콘. 장식용이라 읽지 않는다(라벨은 감싸는 버튼에). 기본 크기는 space[6] */
export function LineIcon({
  name,
  color,
  size,
  filled = false,
  strokeWidth,
}: {
  name: LineIconName;
  color: string;
  size?: number;
  filled?: boolean;
  strokeWidth?: number;
}) {
  const theme = useTheme();
  const box = size ?? theme.space[6];
  const shapes = (filled && FILLED[name]) || ICONS[name];
  const solid = SOLID[name] ?? false;
  const paint = {
    fill: filled || solid ? color : "none",
    stroke: solid ? "none" : color,
    strokeWidth: strokeWidth ?? STROKE[name] ?? 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  } as const;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: box, height: box }}
    >
      <Svg width={box} height={box} viewBox="0 0 24 24">
        {shapes.map((s, i) =>
          "d" in s ? (
            <Path key={i} d={s.d} {...paint} />
          ) : "cx" in s ? (
            <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} {...paint} />
          ) : (
            <Rect key={i} x={s.x} y={s.y} width={s.width} height={s.height} rx={s.rx} {...paint} />
          ),
        )}
      </Svg>
    </View>
  );
}
