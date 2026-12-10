import { useCallback, useRef, useState } from "react";
import type { HostInstance } from "react-native";

import { type DropZone, zoneAt } from "./teamsForm";

/**
 * 편짜기 끌어 놓기 (SCR-205 "회원을 끌어 놓거나"). 칸(팀 카드·안 정한 회원 상자)의 화면 위치를
 * 끌기 시작할 때 재고, 놓은 좌표가 들어간 칸으로 옮긴다. 0 = 아직 안 정한 회원.
 */
export function useDragAssign(onDrop: (userId: string, zone: number) => void) {
  const views = useRef(new Map<number, HostInstance | null>());
  const rects = useRef<DropZone[]>([]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const hoverRef = useRef<number | null>(null);

  const zoneRef = useCallback(
    (key: number) => (view: HostInstance | null) => {
      views.current.set(key, view);
    },
    [],
  );

  const start = useCallback((userId: string) => {
    rects.current = [];
    for (const [key, view] of views.current) {
      view?.measureInWindow((x, y, width, height) => {
        rects.current = [
          ...rects.current.filter((r) => r.key !== key),
          { key, x, y, width, height },
        ];
      });
    }
    setDragging(userId);
  }, []);

  const move = useCallback((x: number, y: number) => {
    const next = zoneAt(rects.current, x, y);
    if (next !== hoverRef.current) {
      hoverRef.current = next;
      setHover(next);
    }
  }, []);

  const end = useCallback(
    (userId: string, point: { x: number; y: number } | null) => {
      const zone = point ? zoneAt(rects.current, point.x, point.y) : null;
      hoverRef.current = null;
      setHover(null);
      setDragging(null);
      if (zone != null) onDrop(userId, zone);
    },
    [onDrop],
  );

  return { dragging, hover, zoneRef, start, move, end };
}
