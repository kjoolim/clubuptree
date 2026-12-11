import type { GolfVenue } from "../api";

export const SOL_ID = "90000000-0000-4000-8000-000000000001";
export const LAKE_ID = "91000000-0000-4000-8000-000000000001";
export const VALLEY_ID = "91000000-0000-4000-8000-000000000002";
export const MOUNTAIN_ID = "91000000-0000-4000-8000-000000000003";

export const SOL: GolfVenue = {
  id: SOL_ID,
  name: "솔빛레이크CC",
  kind: "field",
  sido: "경기",
  sigungu: "양주시",
  holes_total: 27,
  ownership: "대중제",
  verified: true,
  map_url: null,
  courses: [
    { id: LAKE_ID, name: "레이크", holes: 9, par: 36 },
    { id: VALLEY_ID, name: "밸리", holes: 9, par: 36 },
    { id: MOUNTAIN_ID, name: "마운틴", holes: 9, par: 36 },
  ],
  club_used: false,
};

export const SKY: GolfVenue = {
  ...SOL,
  id: "90000000-0000-4000-8000-000000000002",
  name: "하늘레이크CC",
  sigungu: "화성시",
  holes_total: 18,
  courses: [{ id: "91000000-0000-4000-8000-000000000004", name: "전체 18홀", holes: 18, par: 72 }],
};

export const NURI: GolfVenue = {
  ...SOL,
  id: "90000000-0000-4000-8000-000000000003",
  name: "누리레이크GC",
  sido: "강원",
  sigungu: "원주시",
  ownership: "회원제",
  courses: [],
};
