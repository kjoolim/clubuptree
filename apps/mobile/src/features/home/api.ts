import { getEventDetail, listClubEvents } from "../events/rsvpApi";
import { pickNextEvent } from "./nextEvent";

export type NextEvent = Awaited<ReturnType<typeof getEventDetail>>;

/** 진행 중인 일정도 다음 일정으로 잡도록 하루 전부터 불러온다 */
const LOOKBACK_MS = 24 * 3_600_000;

/** SCR-101 next_event 블록 (T-021, FR-A05): 다음 일정 1건의 상세(내 응답·참석 수 포함). 없으면 null */
export async function getNextEvent(clubId: string, now: number): Promise<NextEvent | null> {
  const rows = await listClubEvents(clubId, new Date(now - LOOKBACK_MS).toISOString());
  const next = pickNextEvent(rows, now);
  return next ? getEventDetail(next.id) : null;
}
