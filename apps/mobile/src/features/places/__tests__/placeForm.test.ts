import { i18n, setLocale } from "../../../lib/i18n";
import type { Place } from "../api";
import { buildPlaceInput, emptyPlaceForm, placeFormFrom } from "../placeForm";
import { activePlaces, defaultPlace, placeSubtitle } from "../placeView";

const CLUB = "c1111111-1111-4111-8111-111111111111";
const ID = "f1111111-1111-4111-8111-111111111111";

function place(over: Partial<Place> = {}): Place {
  return {
    id: ID,
    club_id: CLUB,
    name: "솔빛CC",
    map_url: "https://map.kakao.com/?q=sol",
    note: null,
    course_labels: ["OUT", "IN"],
    is_default: true,
    sort: 0,
    archived_at: null,
    ...over,
  };
}

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts ?? {});

describe("SCR-438 장소 입력·설명 (T-020b)", () => {
  beforeAll(async () => {
    await setLocale("ko");
  });

  it("목업 줄 설명: 지도 링크 있음 · 코스 OUT/IN, 메모만 있으면 메모", () => {
    expect(placeSubtitle(place(), t)).toBe("지도 링크 있음 · 코스 OUT/IN");
    expect(placeSubtitle(place({ map_url: null, course_labels: null, note: "연습 모임" }), t)).toBe(
      "연습 모임",
    );
    expect(placeSubtitle(place({ map_url: null, course_labels: null }), t)).toBe("");
  });

  it("보관 안 한 장소와 기본 장소를 고른다", () => {
    const archived = place({
      id: "f2222222-2222-4222-8222-222222222222",
      archived_at: "2026-01-01",
    });
    expect(activePlaces([place(), archived])).toHaveLength(1);
    expect(defaultPlace([archived, place()])?.name).toBe("솔빛CC");
    expect(defaultPlace([place({ is_default: false })])).toBeNull();
  });

  it("폼 → 입력: 공백 정리, 빈 값은 null, 수정이면 id", () => {
    const built = buildPlaceInput(
      { name: " 하늘숲CC ", mapUrl: "", note: "  ", courses: ["", ""] },
      { clubId: CLUB, golf: true },
    );
    expect(built).toEqual({
      ok: true,
      input: { club_id: CLUB, name: "하늘숲CC", map_url: null, note: null, course_labels: null },
    });
    const edit = buildPlaceInput(placeFormFrom(place()), { clubId: CLUB, id: ID, golf: true });
    expect(edit).toMatchObject({ ok: true, input: { id: ID, course_labels: ["OUT", "IN"] } });
  });

  it("이름 없음·잘못된 링크·코스 하나만 쓰면 오류, 족구는 코스를 무시한다", () => {
    expect(buildPlaceInput(emptyPlaceForm, { clubId: CLUB, golf: false })).toEqual({
      ok: false,
      error: "name",
    });
    expect(
      buildPlaceInput(
        { ...emptyPlaceForm, name: "a", mapUrl: "map.kakao.com" },
        { clubId: CLUB, golf: false },
      ),
    ).toEqual({ ok: false, error: "mapUrl" });
    expect(
      buildPlaceInput(
        { ...emptyPlaceForm, name: "a", courses: ["동", ""] },
        { clubId: CLUB, golf: true },
      ),
    ).toEqual({ ok: false, error: "courses" });
    expect(
      buildPlaceInput(
        { ...emptyPlaceForm, name: "a", courses: ["동", ""] },
        { clubId: CLUB, golf: false },
      ),
    ).toMatchObject({ ok: true, input: { course_labels: null } });
  });

  it("코스·링크가 없는 장소도 폼으로 바꾼다", () => {
    expect(placeFormFrom(place({ map_url: null, course_labels: null, note: "비 올 때" }))).toEqual({
      name: "솔빛CC",
      mapUrl: "",
      note: "비 올 때",
      courses: ["", ""],
    });
  });
});
