-- AUTO-GENERATED from packages/core/fixtures/handicap-policy.json — do not edit by hand
-- Regenerate: node scripts/gen-handicap-pgtap.mjs
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"sum","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}}]}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1970,"birth_month":6,"birth_day":15,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  18::numeric,
  'TC-CORE-HP-01'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"best_one","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}},{"id":"r70","label":"70세 이상","when":{"age_gte":70},"adjust":{"op":"add","value":4}}]}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1962,"birth_month":6,"birth_day":15,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  20::numeric,
  'TC-CORE-HP-02'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"sum","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}},{"id":"r70","label":"70세 이상","when":{"age_gte":70},"adjust":{"op":"add","value":4}}]}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1953,"birth_month":6,"birth_day":15,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  24::numeric,
  'TC-CORE-HP-03'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"best_one","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}},{"id":"r70","label":"70세 이상","when":{"age_gte":70},"adjust":{"op":"add","value":4}}]}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1953,"birth_month":6,"birth_day":15,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  22::numeric,
  'TC-CORE-HP-04'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"sum","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}},{"id":"rf","label":"여성","when":{"gender":"female"},"adjust":{"op":"add","value":5}}]}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1962,"birth_month":6,"birth_day":15,"gender":"female","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  25::numeric,
  'TC-CORE-HP-05'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"sum","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}},{"id":"new","label":"신입","when":{"tag":"신입"},"adjust":{"op":"set","value":20}}]}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1962,"birth_month":6,"birth_day":15,"gender":"male","tags":["신입"]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  22::numeric,
  'TC-CORE-HP-06'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"sum","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"rf","label":"여성","when":{"gender":"female"},"adjust":{"op":"add","value":5}}]}'::jsonb, '{"club_handicap_screen":34,"gender":"female","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  36::numeric,
  'TC-CORE-HP-07'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"sum","min_value":0,"max_value":36,"rounding":"round","age_basis":"year_end","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}},{"id":"r70","label":"70세 이상","when":{"age_gte":70},"adjust":{"op":"add","value":4}}]}'::jsonb, '{"club_handicap_screen":18.4,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  18::numeric,
  'TC-CORE-HP-08'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"best_one","min_value":0,"max_value":36,"rounding":"round","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":62},"adjust":{"op":"add","value":2}}],"age_basis":"year_end"}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1963,"birth_month":12,"birth_day":31,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  20::numeric,
  'TC-CORE-HP-09 year_end'
);

select is(
  (public._handicap_compute_pure('{"base":"club_screen","combine":"best_one","min_value":0,"max_value":36,"rounding":"round","rules":[{"id":"r60","label":"60세 이상","when":{"age_gte":62},"adjust":{"op":"add","value":2}}],"age_basis":"event_date"}'::jsonb, '{"club_handicap_screen":18.4,"birth_year":1963,"birth_month":12,"birth_day":31,"gender":"male","tags":[]}'::jsonb, '2025-06-01'::timestamptz)->>'final_value')::numeric,
  18::numeric,
  'TC-CORE-HP-09 event_date'
);


select is(true, true, 'fixture source packages/core/fixtures/handicap-policy.json');
select * from finish();
rollback;
