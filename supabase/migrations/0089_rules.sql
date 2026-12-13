-- T-060: 규칙 스키마·검색 (FR-D01, FR-D02, 04_DATA_MODEL §7, 05_API §2.6)
-- 공식 규칙은 직접 쓴 요약 + 조항 번호 + 원문 링크만. 원문 수록 금지.
-- 초성·동의어 정규화는 packages/core/src/rules/search.ts 와 같은 규칙.
-- 시행 시각은 app_now() (테스트에서 app.now 로 고정).

create or replace function public.hangul_chosung(p_text text)
returns text
language plpgsql
immutable
parallel safe
set search_path = public
as $$
declare
  v_out text := '';
  v_i int;
  v_ch text;
  v_code int;
  v_idx int;
  v_cho text[] := array[
    'ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'
  ];
begin
  if p_text is null or p_text = '' then
    return '';
  end if;
  for v_i in 1..char_length(p_text) loop
    v_ch := substr(p_text, v_i, 1);
    v_code := ascii(v_ch);
    if v_code between 44032 and 55203 then
      v_idx := (v_code - 44032) / 588;
      v_out := v_out || v_cho[v_idx + 1];
    elsif v_ch = any (v_cho) then
      v_out := v_out || v_ch;
    elsif v_ch ~ '^[A-Za-z0-9]$' then
      v_out := v_out || lower(v_ch);
    end if;
  end loop;
  return v_out;
end;
$$;

create or replace function public.rule_like_pattern(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = public
as $$
  select '%' || replace(replace(replace(coalesce(p_text, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
$$;

-- ── 공식 규칙 ──────────────────────────────────────────────

create table public.rule_sources (
  id uuid primary key default gen_random_uuid(),
  sport public.sport_code not null,
  publisher text not null check (char_length(publisher) between 1 and 40),
  edition text not null check (char_length(edition) between 1 and 40),
  effective_from date not null,
  effective_to date,
  official_url text not null check (official_url ~* '^https://'),
  locale text not null default 'ko',
  check (effective_to is null or effective_to >= effective_from),
  unique (sport, publisher, edition)
);
comment on table public.rule_sources is '공식 규칙 출처·버전 (FR-D01). 원문 파일이 아니라 링크만';

create table public.rule_articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.rule_sources on delete cascade,
  ref_code text not null check (char_length(ref_code) between 1 and 40),
  title text not null check (char_length(title) between 1 and 80),
  summary text not null check (char_length(summary) between 1 and 400),
  situation_tags text[] not null default '{}',
  official_url text check (official_url is null or official_url ~* '^https://'),
  search_tsv tsvector generated always as (
    to_tsvector('simple', title || ' ' || summary)
  ) stored,
  chosung text,
  unique (source_id, ref_code)
);
comment on table public.rule_articles is '공식 규칙 요약. 원문 전체 수록 금지 (FR-D01)';
comment on column public.rule_articles.summary is '직접 작성한 상황 요약. 400자 상한';
comment on column public.rule_articles.chosung is '제목+요약 초성. 트리거가 채운다';

create index rule_articles_tsv_idx on public.rule_articles using gin (search_tsv);
create index rule_articles_title_trgm_idx on public.rule_articles using gin (title extensions.gin_trgm_ops);
create index rule_articles_chosung_trgm_idx on public.rule_articles using gin (chosung extensions.gin_trgm_ops);
create index rule_articles_source_idx on public.rule_articles (source_id);

create table public.rule_synonyms (
  term text primary key check (char_length(term) between 1 and 40),
  canonical text not null check (char_length(canonical) between 1 and 40),
  sport public.sport_code
);
comment on table public.rule_synonyms is '검색 동의어. 오비→OB, 해저드→페널티 구역 (FR-D02)';
create unique index rule_synonyms_term_lower_idx on public.rule_synonyms (lower(term));
create index rule_synonyms_sport_idx on public.rule_synonyms (sport);

-- ── 로컬 규칙 (편집 RPC는 T-062. 여기서는 스키마·검색만) ──

create table public.local_rule_templates (
  id uuid primary key default gen_random_uuid(),
  sport public.sport_code not null,
  code text not null unique check (char_length(code) between 1 and 40),
  title_key text not null check (char_length(title_key) between 1 and 80),
  value_schema jsonb not null,
  affects_scoring boolean not null default false
);
comment on table public.local_rule_templates is '자주 쓰는 로컬 규칙 틀 (FR-D04). 쓰기는 시드만';

create table public.local_rules (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  template_id uuid references public.local_rule_templates,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 4000),
  value jsonb,
  scope text[] not null default '{all}',
  related_article_id uuid references public.rule_articles,
  is_active boolean not null default true,
  version int not null default 1 check (version >= 1),
  updated_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  search_tsv tsvector generated always as (
    to_tsvector('simple', title || ' ' || body)
  ) stored,
  chosung text,
  check (
    cardinality(scope) >= 1
    and scope <@ array['all','screen','field','tournament','regular']::text[]
  )
);
comment on table public.local_rules is '클럽 로컬 규칙 (FR-D03). 클라이언트 쓰기는 없고 검색만 (T-060)';

create index local_rules_club_active_idx on public.local_rules (club_id) where is_active;
create index local_rules_tsv_idx on public.local_rules using gin (search_tsv);
create index local_rules_title_trgm_idx on public.local_rules using gin (title extensions.gin_trgm_ops);
create index local_rules_chosung_trgm_idx on public.local_rules using gin (chosung extensions.gin_trgm_ops);

create table public.local_rule_history (
  id bigserial primary key,
  rule_id uuid not null references public.local_rules on delete cascade,
  version int not null check (version >= 1),
  snapshot jsonb not null,
  changed_by uuid not null references public.profiles,
  changed_at timestamptz not null default now()
);
comment on table public.local_rule_history is '로컬 규칙 이력 (FR-D05, P1). 읽기만';

create index local_rule_history_rule_idx on public.local_rule_history (rule_id, version);

create table public.local_rule_acks (
  club_id uuid references public.clubs on delete cascade,
  user_id uuid references public.profiles,
  acked_version_at timestamptz not null,
  primary key (club_id, user_id)
);
comment on table public.local_rule_acks is '로컬 규칙 확인 (FR-D05, P1). 본인·운영진 읽기';

create or replace function public.rule_articles_set_chosung()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.chosung := public.hangul_chosung(coalesce(new.title, '') || ' ' || coalesce(new.summary, ''));
  return new;
end;
$$;

create trigger rule_articles_set_chosung
before insert or update of title, summary on public.rule_articles
for each row execute function public.rule_articles_set_chosung();

create or replace function public.local_rules_set_chosung()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.chosung := public.hangul_chosung(coalesce(new.title, '') || ' ' || coalesce(new.body, ''));
  return new;
end;
$$;

create trigger local_rules_set_chosung
before insert or update of title, body on public.local_rules
for each row execute function public.local_rules_set_chosung();

create trigger local_rules_set_updated_at
before update on public.local_rules
for each row execute function public.set_updated_at();

-- ── RLS · grant (04 §12 P1·P2·P3·P7·P8) ───────────────────
-- 공식 데이터는 로그인한 사용자 읽기. 쓰기는 없음.
-- 로컬 규칙은 회원 읽기. 쓰기는 이후 RPC만 (grant 하지 않음).

alter table public.rule_sources enable row level security;
alter table public.rule_articles enable row level security;
alter table public.rule_synonyms enable row level security;
alter table public.local_rule_templates enable row level security;
alter table public.local_rules enable row level security;
alter table public.local_rule_history enable row level security;
alter table public.local_rule_acks enable row level security;

create policy rule_sources_select on public.rule_sources
  for select to authenticated using (true);
create policy rule_articles_select on public.rule_articles
  for select to authenticated using (true);
create policy rule_synonyms_select on public.rule_synonyms
  for select to authenticated using (true);
create policy local_rule_templates_select on public.local_rule_templates
  for select to authenticated using (true);

create policy local_rules_select on public.local_rules
  for select to authenticated using (public.is_club_member(club_id));

create policy local_rule_history_select on public.local_rule_history
  for select to authenticated using (
    exists (
      select 1 from public.local_rules r
      where r.id = rule_id and public.is_club_member(r.club_id)
    )
  );

create policy local_rule_acks_select on public.local_rule_acks
  for select to authenticated using (
    public.is_club_member(club_id)
    and (user_id = auth.uid() or public.is_club_admin(club_id))
  );

revoke all on table public.rule_sources from public, anon, authenticated;
revoke all on table public.rule_articles from public, anon, authenticated;
revoke all on table public.rule_synonyms from public, anon, authenticated;
revoke all on table public.local_rule_templates from public, anon, authenticated;
revoke all on table public.local_rules from public, anon, authenticated;
revoke all on table public.local_rule_history from public, anon, authenticated;
revoke all on table public.local_rule_acks from public, anon, authenticated;

grant select on table public.rule_sources to authenticated;
grant select on table public.rule_articles to authenticated;
grant select on table public.rule_synonyms to authenticated;
grant select on table public.local_rule_templates to authenticated;
grant select on table public.local_rules to authenticated;
grant select on table public.local_rule_history to authenticated;
grant select on table public.local_rule_acks to authenticated;

revoke all on sequence public.local_rule_history_id_seq from public, anon, authenticated;

-- ── 시드 ──────────────────────────────────────────────────

insert into public.rule_sources (
  id, sport, publisher, edition, effective_from, effective_to, official_url
) values
  (
    '11111111-1111-4111-8111-111111111101',
    'golf', 'R&A·USGA', '2023', '2023-01-01', '2027-12-31',
    'https://www.randa.org/en/rules/rules-hub'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'golf', 'R&A·USGA', '2028', '2028-01-01', null,
    'https://www.randa.org/en/rules/rules-hub'
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'jokgu', '대한민국족구협회', '2024-01-13 개정', '2024-01-13', null,
    'https://jokgu.or.kr/index.do'
  );
insert into public.rule_articles (source_id, ref_code, title, summary, situation_tags, official_url) values
  ('11111111-1111-4111-8111-111111111101', 'Rule 1.1', '홀을 마치는 방법', '스트로크 플레이는 홀마다 친 횟수를 더하고, 매치 플레이는 홀 승부로 겨룬다.', array['스트로크','매치']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 1.2', '다른 사람을 배려하기', '다른 사람의 플레이를 방해하지 않고, 잔디 상처와 볼 마크는 스스로 정리한다.', array['에티켓']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 1.3', '동호회가 더하는 규칙', '위원회가 정한 로컬 규칙이 있으면 그것을 따른다. 멀리건처럼 공식 규칙에 없는 방식은 클럽이 따로 정해야 적용된다.', array['로컬','멀리건']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 3.2', '컨시드(OK)', '매치 플레이에서 상대가 그 홀이나 다음 샷을 인정하면 그 홀이나 샷은 끝난다. 동호회에서는 OK, 컨시드라고 부른다.', array['컨시드','OK']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 4.1', '클럽은 14개까지', '라운드 동안 들고 다니는 클럽은 14개까지다. 깨진 클럽을 바꾸는 조건은 원문 규칙을 본다.', array['클럽','장비']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 6.2', '티잉 구역에서 시작', '그 홀의 첫 샷은 티 마커 사이, 마커 뒤쪽 두 클럽 길이 안에서 공을 두고 친다.', array['티샷']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 6.3', '내 공으로 치기', '홀을 시작한 공으로 그 홀을 마친다. 다른 공을 치면 벌타가 붙는다.', array['잘못된공']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 6.4', '누가 먼저 치나', '홀 도중에는 핀에서 먼 사람이 먼저 친다. 서로 괜찮다면 준비된 사람부터 쳐도 된다.', array['순서']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 7.1', '공을 찾는 시간', '공을 찾는 시간은 3분이다. 그 안에 내 공을 못 찾으면 분실로 본다.', array['분실','3분']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 7.3', '공을 집어 확인', '내 공인지 보려고 집어 들면, 확인한 뒤 원래 자리에 다시 놓는다.', array['확인']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 9.4', '멈춘 공을 움직였을 때', '주소가 있는 공을 내가 움직였으면 원래 자리에 되돌린다. 상황에 따라 벌타가 붙는다.', array['공이동']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 10.1', '스트로크로 치는 것', '공을 치려는 동작으로 클럽이 공에 맞으면 한 번 친 것이다.', array['스트로크']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 10.2', '조언을 주고받지 않기', '같은 편 캐디가 아닌 사람에게 어떻게 치라고 묻거나 알려 주지 않는다.', array['조언']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 11.1', '날아가는 공이 맞았을 때', '친 공이 사람이나 장비에 맞아도, 보통은 벌타 없이 멈춘 곳에서 이어 친다.', array['접촉']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 12.2', '벙커에서 치기', '벙커 안에서는 치기 전에 모래를 시험하거나 고르지 않는다. 솔방울 같은 자연물은 치울 수 있다.', array['벙커']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 13.1', '퍼팅 그린', '그린 위 공은 마크하고 집어 닦을 수 있다. 퍼팅 라인의 손상은 고칠 수 있다.', array['그린']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 13.2', '깃대', '깃대를 꽂은 채 퍼팅해도 되고 빼도 된다. 깃대에 맞은 공은 벌타 없이 그 결과를 따른다.', array['깃대']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 13.3', '구멍에 걸친 공', '구멍 가장자리에 걸린 공은 규칙이 정한 짧은 시간만 기다린다. 그 안에 떨어지면 홀아웃이다.', array['홀아웃']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 14.3', '무릎 높이에서 드롭', '구제할 때는 무릎 높이에서 공을 떨어뜨린다. 구제 구역 밖에 떨어지면 다시 떨어뜨린다.', array['드롭']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 14.7', '잘못된 곳에서 쳤을 때', '구제 지점을 잘못 잡아 치면 벌타가 붙고, 차이가 크면 그 샷을 취소하고 다시 친다.', array['구제']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 15.1', '떨어져 있는 자연물', '붙어 있지 않은 나뭇잎이나 돌은, 공이 움직이지 않게 치울 수 있다.', array['루스임페디먼트']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 15.2', '움직일 수 있는 인공물', '레이크나 병처럼 고정되지 않은 인공물은 치울 수 있다. 공이 움직이면 제자리에 둔다.', array['인공물']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 16.1', '임시 물·수리지·동물 자국', '임시로 고인 물, 수리지, 동물이 판 자국에서는 벌타 없이 가장 가까운 구제 지점으로 드롭할 수 있다.', array['수리지']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 16.3', '박힌 공', '일반 구역에 공이 박히면 벌타 없이 드롭해서 구제할 수 있다.', array['박힌공']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 17.1', '페널티 구역', '노란 말뚝·선 또는 빨간 말뚝·선 안은 페널티 구역이다. 예전에 해저드, 워터해저드라고 부르던 자리다. 빨간 구역은 측면 구제가 더 있다.', array['해저드','페널티']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 17.2', '페널티 구역 안에서 치기', '페널티 구역 안에서도 그대로 칠 수 있다. 그때 클럽이 땅에 닿아도 된다.', array['페널티']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 18.1', '친 곳으로 돌아가기', '스트로크와 거리는 1벌타를 받고, 방금 친 자리에서 다시 치는 구제다.', array['벌타']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 18.2', '아웃 오브 바운드(OB)', '흰 말뚝이나 흰 선 밖은 아웃 오브 바운드다. 오비(OB)가 된 공은 그 홀에서 더 쓰지 않고, 친 곳으로 돌아가 1벌타 후 다시 친다.', array['오비','OB']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 18.2a', '분실구', '3분 안에 내 공을 찾지 못하면 분실구다. 로스트볼이라고도 하며, 오비와 같이 스트로크와 거리로 처리한다.', array['분실구']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 18.3', '잠정구', '오비나 분실이 걱정되면 다음 샷 전에 잠정구라고 알리고 미리 친다. 원래 공을 찾으면 잠정구는 포기한다.', array['잠정구']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 19.2', '언플레이어블', '이 공은 칠 수 없다고 선언하면 1벌타로, 되돌아가기·뒤쪽 드롭·두 클럽 옆 중에서 고른다. 벙커 안에서는 벙커에 두는 선택이 기본이다.', array['언플레이어블']::text[], 'https://www.randa.org/en/rules/rules-hub'),
  ('11111111-1111-4111-8111-111111111101', 'Rule 21.2', '홀 점수 상한', '위원회가 홀의 최대 타수를 정한 경기에서만 그 타수에 닿으면 홀을 마친다. 양파·더블파 상한은 공식 스트로크 플레이의 자동 규칙이 아니다.', array['더블파','양파']::text[], 'https://www.randa.org/en/rules/rules-hub');
insert into public.rule_articles (source_id, ref_code, title, summary, situation_tags, official_url) values
  ('11111111-1111-4111-8111-111111111103', '제1조', '족구란', '족구는 네트를 사이에 두고 두 팀이 발과 머리로 공을 넘겨 점수를 겨루는 경기다.', array['정의']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제2조', '코트', '코트는 직사각형이고, 라인 밖에는 선수가 움직일 공간이 있어야 한다. 치수는 협회 원문을 본다.', array['코트']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제3조', '네트', '코트 한가운데 네트를 친다. 높이와 폭은 협회 원문을 본다.', array['네트']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제4조', '지주', '지주는 코트 밖에 두고, 사람이 부딪히지 않게 보호한다.', array['지주']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제5조', '안테나', '네트 양쪽 끝, 사이드라인 쪽에 안테나를 세워 공이 그 안쪽으로 넘어갔는지 가른다.', array['안테나']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제6조', '라인', '코트 경계는 바닥과 구분되는 선으로 표시한다. 선 안쪽이 인인지 아웃인지는 제22조와 함께 본다.', array['라인']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제7조', '공', '대회에서 쓰는 공은 협회가 공인한 것이다.', array['공']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제8조', '족구화', '족구화는 협회가 인정한 신발을 신는다. 바닥을 해치거나 위험한 신발은 쓰지 않는다.', array['족구화']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제9조', '경기복', '같은 팀은 같은 경기복을 입고 등번호가 보여야 한다. 주장은 띠를 찬다.', array['복장']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제10조', '팀 인원', '생활체육 경기는 한 팀에 4명이 코트에 선다. 등록과 엔트리는 대회 요강을 따른다.', array['인원']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제11조', '감독', '감독은 작전 시간과 선수 교체를 요청할 수 있다. 동호회 연습에는 감독이 없을 수 있다.', array['감독']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제12조', '주장', '주장이 코트, 공, 애매한 판정을 심판에게 물을 수 있다.', array['주장']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제13조', '선수', '규칙을 지키고 상대에게 예의를 갖춘다. 대회에서 인원이 모자라면 실격이 될 수 있다.', array['선수']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제14조', '등번호', '등번호는 경기 시작 전에 정하고, 시작한 뒤에는 바꾸지 않는다.', array['배번']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제15조', '득점', '공이 상대 코트에 제대로 떨어지거나 상대가 반칙을 하면 우리 득점이다. 우리 실수는 상대 득점이 된다.', array['득점']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제16조', '랠리와 세트', '경기는 받기, 띄우기, 차기, 서브로 랠리를 이어 간다. 한 세트의 점수와 몇 세트를 먼저 이기면 끝나는지는 협회 원문과 대회 요강을 본다.', array['세트','랠리']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제17조', '기록', '공식 경기는 기록지에 점수와 출전 선수를 남긴다.', array['기록']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제18조', '대회 성적', '대회 순위는 협회가 정한 성적 산출을 따른다.', array['성적']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제19조', '안전', '장신구처럼 다칠 수 있는 것은 피한다. 공식 대회는 보험 가입이 전제다.', array['안전']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제20조', '해설', '공식 대회 해설은 선수와 심판을 방해하지 않는 선에서 한다.', array['해설']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제21조', '서브', '서브(서비스)는 정해진 구역에서 순서대로 넣는다. 성공과 실패의 기준은 원문 제21조를 본다.', array['서브']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제22조', '랠리 중 판정', '랠리가 살아있는 동안 인·아웃, 네트, 몸이 공에 닿은 횟수(터치)는 이 조로 가른다.', array['터치','네트']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제23조', '주의', '가벼운 위반은 주의로 알린다.', array['주의']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제24조', '경고', '같은 잘못이 반복되거나 더 크면 경고가 되고, 점수로 이어질 수 있다.', array['경고']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제25조', '퇴장', '심한 위반은 그 선수를 코트 밖으로 내보낼 수 있다.', array['퇴장']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제26조', '실격', '자격을 잃거나 선수가 모자란 채 경기를 이어 갈 수 없으면 그 경기는 실격이 될 수 있다.', array['실격']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제27조', '몰수', '경기를 포기하거나 나오지 않으면 몰수패로 처리될 수 있다.', array['몰수']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제28조', '상벌', '페어플레이를 벗어난 행동에는 협회 상벌 규정을 적용한다.', array['상벌']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제29조', '규칙에 없을 때', '이 규칙에 없는 상황은 협회가 정한 다른 규정과 그 대회 요강을 따른다.', array['기타']::text[], 'https://jokgu.or.kr/index.do'),
  ('11111111-1111-4111-8111-111111111103', '제30조', '이의', '판정에 이의가 있으면 경기가 끝난 뒤 소청 절차로 제기한다.', array['이의']::text[], 'https://jokgu.or.kr/index.do');
insert into public.rule_synonyms (term, canonical, sport) values
  ('오비', 'OB', 'golf'),
  ('ob', 'OB', 'golf'),
  ('아웃오브바운드', 'OB', 'golf'),
  ('아웃 오브 바운드', 'OB', 'golf'),
  ('해저드', '페널티 구역', 'golf'),
  ('hazard', '페널티 구역', 'golf'),
  ('워터해저드', '페널티 구역', 'golf'),
  ('페널티구역', '페널티 구역', 'golf'),
  ('양파', '더블파', 'golf'),
  ('컨시드', 'OK', 'golf'),
  ('concede', 'OK', 'golf'),
  ('ok', 'OK', 'golf'),
  ('멀리건', '멀리건', 'golf'),
  ('mulligan', '멀리건', 'golf'),
  ('언플레이어블', '언플레이어블', 'golf'),
  ('unplayable', '언플레이어블', 'golf'),
  ('분실구', '분실구', 'golf'),
  ('로스트볼', '분실구', 'golf'),
  ('lost ball', '분실구', 'golf'),
  ('잠정구', '잠정구', 'golf'),
  ('provisional', '잠정구', 'golf'),
  ('서비스', '서브', 'jokgu'),
  ('serve', '서브', 'jokgu');
insert into public.local_rule_templates (sport, code, title_key, value_schema, affects_scoring) values
  ('golf', 'mulligan', 'rules.templates.mulligan', '{"type":"int","min":0,"max":3}'::jsonb, true),
  ('golf', 'concede_distance', 'rules.templates.concedeDistance', '{"type":"int","min":0,"max":10,"unit":"m"}'::jsonb, false),
  ('golf', 'first_hole_all_par', 'rules.templates.firstHoleAllPar', '{"type":"bool"}'::jsonb, true),
  ('golf', 'double_par_cap', 'rules.templates.doubleParCap', '{"type":"bool"}'::jsonb, true),
  ('golf', 'screen_give_distance', 'rules.templates.screenGive', '{"type":"int","min":0,"max":5,"unit":"m"}'::jsonb, false),
  ('jokgu', 'jokgu_set_points', 'rules.templates.jokguSetPoints', '{"type":"int","min":7,"max":21}'::jsonb, true),
  ('jokgu', 'jokgu_deuce_cap', 'rules.templates.jokguDeuceCap', '{"type":"int","min":0,"max":5}'::jsonb, true),
  ('jokgu', 'serve_order', 'rules.templates.serveOrder', '{"type":"text"}'::jsonb, false),
  ('jokgu', 'skill_handicap_points', 'rules.templates.skillHandicap', '{"type":"int","min":0,"max":5}'::jsonb, true),
  ('jokgu', 'three_player_fallback', 'rules.templates.threePlayer', '{"type":"bool"}'::jsonb, false);

-- ── 검색 ──────────────────────────────────────────────────
-- normalize_rule_query: core normalizeRuleQuery 와 같은 순서.
-- 1) 공백 정리 2) 종목이 맞는 동의어 3) 라틴만 있으면 대문자 4) 초성이면 chosung

create or replace function public.normalize_rule_query(
  p_query text,
  p_sport public.sport_code
)
returns table(kind text, q text, via_synonym boolean)
language plpgsql
stable
set search_path = public
as $$
declare
  v_trim text;
  v_key text;
  v_canon text;
  v_hit boolean := false;
  v_compact text;
begin
  v_trim := regexp_replace(trim(coalesce(p_query, '')), '\s+', ' ', 'g');
  if v_trim = '' then
    kind := 'empty';
    q := '';
    via_synonym := false;
    return next;
    return;
  end if;
  v_key := lower(v_trim);
  select s.canonical into v_canon
  from public.rule_synonyms s
  where lower(regexp_replace(trim(s.term), '\s+', ' ', 'g')) = v_key
    and (p_sport is null or s.sport is null or s.sport = p_sport)
  order by s.term
  limit 1;
  if found then
    v_hit := true;
    v_trim := v_canon;
  elsif v_trim ~ '^[A-Za-z0-9 ]+$' then
    v_trim := upper(v_trim);
  end if;
  v_compact := regexp_replace(v_trim, '\s+', '', 'g');
  if v_compact <> '' and v_compact !~ '[^ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ]' then
    kind := 'chosung';
    q := v_compact;
    via_synonym := v_hit;
    return next;
    return;
  end if;
  kind := 'text';
  q := v_trim;
  via_synonym := v_hit;
  return next;
end;
$$;

-- search_rules: 동의어 정규화 뒤, 초성이면 chosung like(+동의어 확장),
-- 아니면 전문검색 또는 similarity(title) > 0.2 또는 제목·본문 포함.
-- 로컬 규칙이 공식 규칙보다 먼저. (04 §7, FR-D02)
create or replace function public.search_rules(
  p_club uuid default null,
  p_query text default null,
  p_sport public.sport_code default null
)
returns table (
  id uuid,
  source text,
  title text,
  snippet text,
  ref_code text,
  edition text,
  overrides_official boolean
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_sport public.sport_code;
  v_club_sport public.sport_code;
  v_kind text;
  v_q text;
  v_include_local boolean := false;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_query, '')) > 80 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_club is not null then
    if not public.is_club_member(p_club) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    select c.sport into v_club_sport from public.clubs c where c.id = p_club;
    v_include_local := p_sport is null or p_sport = v_club_sport;
  end if;
  v_sport := coalesce(p_sport, v_club_sport);

  select n.kind, n.q into v_kind, v_q
  from public.normalize_rule_query(p_query, v_sport) n;
  if v_kind is null or v_kind = 'empty' or v_q = '' then
    return;
  end if;

  return query
  with exp as (
    select distinct s.canonical as canon
    from public.rule_synonyms s
    where v_kind = 'chosung'
      and (v_sport is null or s.sport is null or s.sport = v_sport)
      and public.hangul_chosung(s.term) like public.rule_like_pattern(v_q) escape '\'
      and replace(lower(s.canonical), ' ', '') <> v_q
      and char_length(s.canonical) > 0
  ),
  local_hits as (
    select
      r.id,
      'local'::text as source,
      r.title,
      left(regexp_replace(r.body, '\s+', ' ', 'g'), 140) as snippet,
      a.ref_code,
      null::text as edition,
      (r.related_article_id is not null) as overrides_official,
      case
        when lower(r.title) = lower(v_q) then 1::double precision
        else similarity(r.title, v_q)::double precision
      end as sim
    from public.local_rules r
    left join public.rule_articles a on a.id = r.related_article_id
    where v_include_local
      and r.club_id = p_club
      and r.is_active
      and (
        (
          v_kind = 'chosung'
          and (
            r.chosung like public.rule_like_pattern(v_q) escape '\'
            or exists (
              select 1 from exp e
              where r.title ilike public.rule_like_pattern(e.canon) escape '\'
                 or r.body ilike public.rule_like_pattern(e.canon) escape '\'
            )
          )
        )
        or (
          v_kind = 'text'
          and (
            r.search_tsv @@ plainto_tsquery('simple', v_q)
            or similarity(r.title, v_q) > 0.2
            or r.title ilike public.rule_like_pattern(v_q) escape '\'
            or r.body ilike public.rule_like_pattern(v_q) escape '\'
          )
        )
      )
  ),
  official_hits as (
    select
      a.id,
      'official'::text as source,
      a.title,
      left(regexp_replace(a.summary, '\s+', ' ', 'g'), 140) as snippet,
      a.ref_code,
      s.edition,
      false as overrides_official,
      case
        when lower(a.title) = lower(v_q) then 1::double precision
        else similarity(a.title, v_q)::double precision
      end as sim
    from public.rule_articles a
    join public.rule_sources s on s.id = a.source_id
    where s.effective_from <= public.app_now()::date
      and (s.effective_to is null or s.effective_to >= public.app_now()::date)
      and (v_sport is null or s.sport = v_sport)
      and (
        (
          v_kind = 'chosung'
          and (
            a.chosung like public.rule_like_pattern(v_q) escape '\'
            or exists (
              select 1 from exp e
              where a.title ilike public.rule_like_pattern(e.canon) escape '\'
                 or a.summary ilike public.rule_like_pattern(e.canon) escape '\'
            )
          )
        )
        or (
          v_kind = 'text'
          and (
            a.search_tsv @@ plainto_tsquery('simple', v_q)
            or similarity(a.title, v_q) > 0.2
            or a.title ilike public.rule_like_pattern(v_q) escape '\'
            or a.summary ilike public.rule_like_pattern(v_q) escape '\'
          )
        )
      )
  )
  select
    h.id, h.source, h.title, h.snippet, h.ref_code, h.edition, h.overrides_official
  from (
    select * from local_hits
    union all
    select * from official_hits
  ) h
  order by case when h.source = 'local' then 0 else 1 end, h.sim desc, h.title
  limit 50;
end;
$$;

revoke all on function public.hangul_chosung(text) from public, anon, authenticated;
revoke all on function public.rule_like_pattern(text) from public, anon, authenticated;
revoke all on function public.rule_articles_set_chosung() from public, anon, authenticated;
revoke all on function public.local_rules_set_chosung() from public, anon, authenticated;
revoke all on function public.normalize_rule_query(text, public.sport_code) from public, anon, authenticated;
revoke all on function public.search_rules(uuid, text, public.sport_code) from public, anon, authenticated;
grant execute on function public.search_rules(uuid, text, public.sport_code) to authenticated;


-- ── 계정 병합 (local_rules.updated_by, history.changed_by, acks.user_id) ──

create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('club_members', 'removed_by'),
    ('invites', 'created_by'),
    ('term_officers', 'user_id'),
    ('home_layouts', 'published_by'),
    ('audit_logs', 'actor_id'),
    ('clubs', 'created_by'),
    ('club_settings', 'payer_user_id'),
    ('roster_links', 'placeholder_id'),
    ('roster_links', 'created_by'),
    ('roster_links', 'claimed_by'),
    ('member_private', 'user_id'),
    ('member_private', 'updated_by'),
    ('profiles', 'merged_into'),
    ('events', 'created_by'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('attendance', 'checked_by'),
    ('no_shows', 'user_id'),
    ('notices', 'created_by'),
    ('notice_reads', 'user_id'),
    ('push_tokens', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('notifications', 'user_id'),
    ('dues_items', 'created_by'),
    ('dues_payments', 'user_id'),
    ('dues_payments', 'marked_by'),
    ('sponsorships', 'sponsor_user_id'),
    ('sponsorships', 'recorded_by'),
    ('team_sheets', 'created_by'),
    ('team_sheets', 'updated_by'),
    ('team_slots', 'user_id'),
    ('matches', 'entered_by'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('match_disputes', 'opened_by'),
    ('match_disputes', 'resolved_by'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('saved_group_constraints', 'created_by'),
    ('handicap_policies', 'updated_by'),
    ('member_fixed_handicaps', 'user_id'),
    ('member_fixed_handicaps', 'set_by'),
    ('handicap_snapshots', 'user_id'),
    ('handicap_snapshots', 'overridden_by'),
    ('award_grants', 'user_id'),
    ('award_grants', 'granted_by'),
    ('event_series', 'created_by'),
    ('golf_venues', 'created_by'),
    ('golf_venue_courses', 'created_by'),
    ('golf_course_suggestions', 'created_by'),
    ('account_deletions', 'user_id'),
    ('account_export_events', 'user_id'),
    ('member_grades', 'user_id'),
    ('member_grades', 'updated_by'),
    ('play_sessions', 'opened_by'),
    ('session_players', 'user_id'),
    ('session_players', 'checked_in_by'),
    ('session_queue', 'created_by'),
    ('session_games', 'updated_by'),
    ('session_games', 'pending_format_by'),
    ('session_game_edits', 'edited_by'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rules', 'updated_by'),
    ('local_rule_history', 'changed_by'),
    ('local_rule_acks', 'user_id')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

-- UNIQUE(club_id, user_id, rule_key, ref_id) → composite-key 목록 필수 (TC-DB 0029 가드)
create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('term_officers', 'user_id'),
    ('member_private', 'user_id'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('no_shows', 'user_id'),
    ('notice_reads', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('dues_payments', 'user_id'),
    ('profiles', 'merged_into'),
    ('team_slots', 'user_id'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('member_fixed_handicaps', 'user_id'),
    ('handicap_snapshots', 'user_id'),
    ('account_deletions', 'user_id'),
    ('member_grades', 'user_id'),
    ('session_players', 'user_id'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rule_acks', 'user_id')
$$;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;

-- merge: xp_events unique 충돌 처리
create or replace function public.merge_member_references(
  p_from uuid,
  p_to uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for r in select * from public.merge_member_reference_targets() loop
    if r.table_name = 'club_members' and r.column_name = 'user_id' then
      update public.club_members f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.club_members t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.term_officers t where t.term_id = f.term_id and t.user_id = p_to);
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_private t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'member_fixed_handicaps' and r.column_name = 'user_id' then
      update public.member_fixed_handicaps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_fixed_handicaps t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_fixed_handicaps where user_id = p_from;
    elsif r.table_name = 'member_grades' and r.column_name = 'user_id' then
      update public.member_grades f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_grades t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_grades where user_id = p_from;
    elsif r.table_name = 'session_players' and r.column_name = 'user_id' then
      update public.session_players f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.session_players t where t.session_id = f.session_id and t.user_id = p_to);
      delete from public.session_players where user_id = p_from;
    elsif r.table_name = 'handicap_snapshots' and r.column_name = 'user_id' then
      update public.handicap_snapshots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.handicap_snapshots t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.handicap_snapshots where user_id = p_from;
    elsif r.table_name = 'award_grants' and r.column_name = 'user_id' then
      update public.award_grants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.award_grants t
        where t.event_id is not distinct from f.event_id
          and t.award_type_id = f.award_type_id
          and t.user_id = p_to
          and t.status = 'granted');
      delete from public.award_grants where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_facilitators t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_rsvps t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.attendance t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.no_shows t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.notice_reads t where t.notice_id = f.notice_id and t.user_id = p_to);
      delete from public.notice_reads where user_id = p_from;
    elsif r.table_name = 'notification_prefs' and r.column_name = 'user_id' then
      delete from public.notification_prefs where user_id = p_from
        and exists (select 1 from public.notification_prefs t where t.user_id = p_to);
      update public.notification_prefs set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'dues_payments' and r.column_name = 'user_id' then
      update public.dues_payments t
      set paid = (t.paid or f.paid),
          paid_at = case
            when (t.paid or f.paid) and not (t.paid and f.paid) then
              case when f.paid then f.paid_at else t.paid_at end
            when t.paid and f.paid then coalesce(t.paid_at, f.paid_at)
            else null end,
          memo = case when f.paid and not t.paid then f.memo when t.paid then t.memo else coalesce(t.memo, f.memo) end,
          marked_by = case when f.paid and not t.paid then f.marked_by when t.paid then t.marked_by else coalesce(t.marked_by, f.marked_by) end
      from public.dues_payments f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.dues_payments f using public.dues_payments t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.dues_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'team_slots' and r.column_name = 'user_id' then
      update public.team_slots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.team_slots t where t.sheet_id = f.sheet_id and t.user_id = p_to);
      delete from public.team_slots where user_id = p_from;
    elsif r.table_name = 'match_participants' and r.column_name = 'user_id' then
      update public.match_participants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_participants t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_participants where user_id = p_from;
    elsif r.table_name = 'golf_scores' and r.column_name = 'user_id' then
      update public.golf_scores f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.golf_scores t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.golf_scores where user_id = p_from;
    elsif r.table_name = 'match_confirmations' and r.column_name = 'user_id' then
      update public.match_confirmations f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_confirmations t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_confirmations where user_id = p_from;
    elsif r.table_name = 'xp_events' and r.column_name = 'user_id' then
      delete from public.xp_events f
      where f.user_id = p_from
        and exists (
          select 1 from public.xp_events t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.rule_key = f.rule_key
            and t.ref_id = f.ref_id
        );
      update public.xp_events set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_badges' and r.column_name = 'user_id' then
      delete from public.user_badges f
      where f.user_id = p_from
        and exists (
          select 1 from public.user_badges t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.badge_id = f.badge_id
        );
      update public.user_badges set user_id = p_to where user_id = p_from;
      update public.user_badges ub
      set featured = false
      from (
        select x.ctid as rid,
               row_number() over (
                 partition by x.club_id
                 order by x.earned_at asc, x.badge_id
               ) as rn
        from public.user_badges x
        where x.user_id = p_to and x.featured
      ) ranked
      where ub.ctid = ranked.rid and ranked.rn > 3;
    elsif r.table_name = 'player_ratings' and r.column_name = 'user_id' then
      delete from public.player_ratings f
      where f.user_id = p_from
        and exists (
          select 1 from public.player_ratings t
          where t.club_id = f.club_id and t.user_id = p_to and t.metric = f.metric
        );
      update public.player_ratings set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    elsif r.table_name = 'account_deletions' and r.column_name = 'user_id' then
      delete from public.account_deletions where user_id = p_from
        and exists (select 1 from public.account_deletions t where t.user_id = p_to);
      update public.account_deletions set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'local_rule_acks' and r.column_name = 'user_id' then
      update public.local_rule_acks t
      set acked_version_at = greatest(t.acked_version_at, f.acked_version_at)
      from public.local_rule_acks f
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      delete from public.local_rule_acks f
      using public.local_rule_acks t
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      update public.local_rule_acks set user_id = p_to where user_id = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;


  -- 배열 열: user_ids / team1 / team2 원소 치환 (TC-DB-BM-09)
  update public.session_queue
  set user_ids = public._bm_uuid_array_replace(user_ids, p_from, p_to)
  where p_from = any (user_ids);

  update public.session_games
  set team1 = public._bm_uuid_array_replace(team1, p_from, p_to),
      team2 = public._bm_uuid_array_replace(team2, p_from, p_to)
  where p_from = any (team1) or p_from = any (team2);

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;




revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;
