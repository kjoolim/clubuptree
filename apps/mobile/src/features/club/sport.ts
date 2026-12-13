/** 클럽 종목 (DB sport_code). FR-I01 배드민턴 추가 */
export type SportCode = "golf" | "jokgu" | "badminton";

export const SPORT_CODES: readonly SportCode[] = ["jokgu", "golf", "badminton"] as const;

export function isGolf(sport: SportCode | string | undefined | null): boolean {
  return sport === "golf";
}

export function isBadminton(sport: SportCode | string | undefined | null): boolean {
  return sport === "badminton";
}

/** i18n 키: club.create.sportGolf | sportJokgu | sportBadminton */
export function sportLabelKey(sport: SportCode | string): string {
  if (sport === "golf") return "club.create.sportGolf";
  if (sport === "badminton") return "club.create.sportBadminton";
  return "club.create.sportJokgu";
}
