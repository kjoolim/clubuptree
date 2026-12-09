-- AUTO-GENERATED from packages/core/fixtures/awards-assign.json — do not edit by hand
-- Regenerate: node scripts/gen-awards-pgtap.mjs
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'medalist' limit 1),
  'A',
  'TC-CORE-AW-01 medalist'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net1' limit 1),
  'A',
  'TC-CORE-AW-01 net1'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net2' limit 1),
  'B',
  'TC-CORE-AW-01 net2'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net3' limit 1),
  'C',
  'TC-CORE-AW-01 net3'
);

select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'medalist' limit 1),
  'A',
  'TC-CORE-AW-02 medalist'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net1' limit 1),
  'B',
  'TC-CORE-AW-02 net1'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net2' limit 1),
  'C',
  'TC-CORE-AW-02 net2'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net3' limit 1),
  'D',
  'TC-CORE-AW-02 net3'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a,
         jsonb_array_elements(coalesce(a->'skipped','[]'::jsonb)) sk
    where a->>'award_type_id' = 'net1'
      and sk->>'user_id' = 'A'
      and sk->>'reason' = 'max_per_event'
  ),
  'TC-CORE-AW-02 skip A'
);

select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1,"same_award_cooldown":{"unit":"months","value":6}}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"B","award_type_id":"net1","granted_at":"2025-03-01"}],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'medalist' limit 1),
  'A',
  'TC-CORE-AW-03 medalist'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1,"same_award_cooldown":{"unit":"months","value":6}}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"B","award_type_id":"net1","granted_at":"2025-03-01"}],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net1' limit 1),
  'C',
  'TC-CORE-AW-03 net1'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1,"same_award_cooldown":{"unit":"months","value":6}}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"B","award_type_id":"net1","granted_at":"2025-03-01"}],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net2' limit 1),
  'B',
  'TC-CORE-AW-03 net2'
);
select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1,"same_award_cooldown":{"unit":"months","value":6}}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"B","award_type_id":"net1","granted_at":"2025-03-01"}],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net3' limit 1),
  'D',
  'TC-CORE-AW-03 net3'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1,"same_award_cooldown":{"unit":"months","value":6}}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"B","award_type_id":"net1","granted_at":"2025-03-01"}],"manual":[]}'::jsonb)) a,
         jsonb_array_elements(coalesce(a->'skipped','[]'::jsonb)) sk
    where a->>'award_type_id' = 'net1'
      and sk->>'user_id' = 'B'
      and sk->>'reason' = 'same_award_cooldown'
  ),
  'TC-CORE-AW-03 skip B'
);

select is(
  (
    select count(distinct a->>'user_id')
    from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"group_once_per_event":true}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"group_once_per_event":true}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"group_once_per_event":true}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"group_once_per_event":true}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb)) a
    where a->>'award_type_id' in ('net1','net2','net3')
  )::int,
  3,
  'TC-CORE-AW-04 distinct net winners'
);

select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_year":2}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_year":2}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_year":2}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_year":2}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"A","award_type_id":"net2","granted_at":"2025-01-10"},{"user_id":"A","award_type_id":"net3","granted_at":"2025-02-10"}],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net1' limit 1),
  'B',
  'TC-CORE-AW-05 net1'
);
select isnt(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_year":2}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_year":2}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_year":2}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_year":2}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"A","award_type_id":"net2","granted_at":"2025-01-10"},{"user_id":"A","award_type_id":"net3","granted_at":"2025-02-10"}],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'medalist' limit 1),
  'A',
  'TC-CORE-AW-05 not A'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_year":2}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_year":2}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_year":2}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_year":2}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[{"user_id":"A","award_type_id":"net2","granted_at":"2025-01-10"},{"user_id":"A","award_type_id":"net3","granted_at":"2025-02-10"}],"manual":[]}'::jsonb)) a,
         jsonb_array_elements(coalesce(a->'skipped','[]'::jsonb)) sk
    where a->>'award_type_id' = 'medalist'
      and sk->>'user_id' = 'A'
      and sk->>'reason' = 'max_per_year'
  ),
  'TC-CORE-AW-05 skip A'
);

select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{}},{"id":"net4","name":"네트 4위","method":"rank","criteria":{"metric":"net","rank":4},"priority":23}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net4' limit 1),
  null,
  'TC-CORE-AW-06 net4'
);
select ok(
  coalesce((select (a->'basis'->>'empty')::boolean from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{}},{"id":"net4","name":"네트 4위","method":"rank","criteria":{"metric":"net","rank":4},"priority":23}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3}],"stats":{},"history":[],"manual":[]}'::jsonb)) a where a->>'award_type_id' = 'net4' limit 1), false),
  'TC-CORE-AW-06 empty basis'
);

select is(
  (select a->>'user_id' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"longest","name":"롱기스트","method":"manual","criteria":{},"priority":30,"dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[{"award_type_id":"longest","user_id":"A"}]}'::jsonb)) a where a->>'award_type_id' = 'longest' limit 1),
  'A',
  'TC-CORE-AW-07 longest'
);
select ok(
  coalesce(jsonb_array_length((select a->'warnings' from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"longest","name":"롱기스트","method":"manual","criteria":{},"priority":30,"dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[{"award_type_id":"longest","user_id":"A"}]}'::jsonb)) a where a->>'award_type_id' = 'longest' limit 1)), 0) > 0,
  'TC-CORE-AW-07 warning'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"longest","name":"롱기스트","method":"manual","criteria":{},"priority":30,"dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[{"award_type_id":"longest","user_id":"A"}]}'::jsonb)) a,
         jsonb_array_elements(coalesce(a->'skipped','[]'::jsonb)) sk
    where a->>'award_type_id' = 'longest'
      and sk->>'user_id' = 'A'
      and sk->>'reason' = 'max_per_event'
  ),
  'TC-CORE-AW-07 skip A'
);

select is(public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb), public._awards_assign('{"event_date":"2025-06-15","award_types":[{"id":"medalist","name":"메달리스트","method":"rank","criteria":{"metric":"gross","rank":1},"priority":10,"dedupe":{"max_per_event":1}},{"id":"net1","name":"네트 1위","method":"rank","criteria":{"metric":"net","rank":1},"priority":20,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net2","name":"네트 2위","method":"rank","criteria":{"metric":"net","rank":2},"priority":21,"group_key":"순위상","dedupe":{"max_per_event":1}},{"id":"net3","name":"네트 3위","method":"rank","criteria":{"metric":"net","rank":3},"priority":22,"group_key":"순위상","dedupe":{"max_per_event":1}}],"gross_standings":[{"user_id":"A","rank":1}],"net_standings":[{"user_id":"A","rank":1},{"user_id":"B","rank":2},{"user_id":"C","rank":3},{"user_id":"D","rank":4}],"stats":{},"history":[],"manual":[]}'::jsonb), 'TC-CORE-AW-08 idempotent');

select is(true, true, 'fixture source packages/core/fixtures/awards-assign.json');
select * from finish();
rollback;
