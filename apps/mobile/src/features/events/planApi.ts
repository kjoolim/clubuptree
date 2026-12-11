// 연간 일정표 API (FR-A33, SCR-439a, 05_API get_series_plan·update_series_plan·copy_series_next_year)

import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const planItem = z.object({
  event_id: z.string().uuid(),
  series_index: z.number().int(),
  starts_at: z.string(),
  place_id: z.string().uuid().nullable(),
  place_name: z.string().nullable(),
  place_url: z.string().nullable(),
  tee_time: z.string().nullable(),
  cancelled: z.boolean(),
  overridden: z.array(z.string()),
  has_records: z.boolean(),
});

const seriesPlan = z.object({
  series: z.object({
    id: z.string().uuid(),
    club_id: z.string().uuid(),
    rrule: z.string(),
    dtstart_local: z.string(),
    tz: z.string(),
    until_date: z.string().nullable(),
    max_count: z.number().int().nullable(),
    title: z.string(),
    place_name: z.string().nullable(),
    season_label: z.string().nullable(),
    ended_at: z.string().nullable(),
    next_of: z.string().uuid().nullable(),
    next_series_id: z.string().uuid().nullable(),
  }),
  items: z.array(planItem),
});

export type PlanItem = z.infer<typeof planItem>;
export type SeriesPlan = z.infer<typeof seriesPlan>;

export async function getSeriesPlan(seriesId: string): Promise<SeriesPlan> {
  const { data, error } = await getSupabase().rpc("get_series_plan", { p_series_id: seriesId });
  if (error) throw error;
  return seriesPlan.parse(data);
}

const planEdit = z
  .object({
    event_id: z.string().uuid(),
    starts_at: z.string().min(1).optional(),
    place_id: z.string().uuid().nullable().optional(),
    place_name: z.string().trim().max(60).nullable().optional(),
    place_url: z
      .string()
      .trim()
      .regex(/^https?:\/\//i)
      .nullable()
      .optional(),
    tee_time: z.string().min(1).nullable().optional(),
    cancel: z.literal(true).optional(),
  })
  .strict();

export type PlanEdit = z.infer<typeof planEdit>;

const planResult = z.object({
  updated: z.number().int(),
  cancelled: z.number().int(),
  skipped_with_records: z.number().int(),
});

export type PlanResult = z.infer<typeof planResult>;

/** 여러 회차를 한 번에 '이 일정만' 수정·쉬는 달로 (알림 1번) */
export async function updateSeriesPlan(seriesId: string, items: PlanEdit[]): Promise<PlanResult> {
  const { data, error } = await getSupabase().rpc("update_series_plan", {
    p_series_id: seriesId,
    p_items: z.array(planEdit).min(1).max(200).parse(items),
  });
  if (error) throw error;
  return planResult.parse(data);
}

const copyResult = z.object({
  series_id: z.string().uuid(),
  event_ids: z.array(z.string().uuid()),
});

export async function copySeriesNextYear(
  seriesId: string,
  carryMonthPlaces: boolean,
): Promise<z.infer<typeof copyResult>> {
  const { data, error } = await getSupabase().rpc("copy_series_next_year", {
    p_series_id: seriesId,
    p_carry_month_places: carryMonthPlaces,
  });
  if (error) throw error;
  return copyResult.parse(data);
}
