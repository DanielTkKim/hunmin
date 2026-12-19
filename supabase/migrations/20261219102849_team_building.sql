-- 팀 빌딩 스펙(team-building-spec.md): 입장 완료 단계, 팀 구성 저장, 학생용 조회 함수.

-- 1. 입장 완료 단계 ------------------------------------------------------------
-- null이면 입장 중, 값이 있으면 팀 빌딩 단계다. 입장 자체는 막지 않는다.
alter table public.class_sessions
  add column team_building_started_at timestamptz;

grant update (team_building_started_at) on public.class_sessions to authenticated;

-- 2. 팀 구성 -------------------------------------------------------------------
-- 세션당 구성은 하나다. 다시 완료하면 지우고 새로 만든다(이전 구성은 보관하지 않는다).
create table public.team_builds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.class_sessions (id) on delete cascade,
  -- all: 전체 활동(팀 하나가 전체를 뜻한다), teams: 팀으로 나눈 구성
  mode text not null check (mode in ('all', 'teams')),
  published_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  build_id uuid not null references public.team_builds (id) on delete cascade,
  number int not null check (number >= 1),
  unique (build_id, number)
);

-- participant_id가 유니크라서 한 학생은 한 팀에만 속한다.
create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  participant_id uuid not null unique references public.session_participants (id) on delete cascade,
  primary key (team_id, participant_id)
);

alter table public.team_builds enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;

-- 강사는 자기 세션의 구성만 읽는다. 쓰기는 publish_team_build()만 한다.
-- 게스트에게는 이 테이블을 직접 읽을 권한이 없고, my_team()으로만 자기 팀을 본다.
create policy "team_builds_select_teacher" on public.team_builds
  for select
  to authenticated
  using (
    exists (
      select 1 from public.class_sessions s
      where s.id = team_builds.session_id and s.teacher_id = (select auth.uid())
    )
  );

create policy "teams_select_teacher" on public.teams
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.team_builds b
      join public.class_sessions s on s.id = b.session_id
      where b.id = teams.build_id and s.teacher_id = (select auth.uid())
    )
  );

create policy "team_members_select_teacher" on public.team_members
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.teams t
      join public.team_builds b on b.id = t.build_id
      join public.class_sessions s on s.id = b.session_id
      where t.id = team_members.team_id and s.teacher_id = (select auth.uid())
    )
  );

revoke all on public.team_builds, public.teams, public.team_members from anon, authenticated;
grant select on public.team_builds, public.teams, public.team_members to authenticated;

-- RLS 정책의 조인과 my_team()이 쓴다.
create index teams_build_id_idx on public.teams (build_id);
create index team_members_team_id_idx on public.team_members (team_id);

-- 3. 강사용 함수 -----------------------------------------------------------------
-- 입장 완료를 기록한다. 이미 시작했으면 처음 시각을 그대로 둔다.
create function public.start_team_building(p_session_id uuid)
returns public.class_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.class_sessions;
begin
  update public.class_sessions
  set team_building_started_at = coalesce(team_building_started_at, now())
  where id = p_session_id
    and teacher_id = (select auth.uid())
    and status = 'open'
    and expires_at > now()
  returning * into v_row;

  if not found then
    raise exception 'session_not_found';
  end if;
  return v_row;
end;
$$;

-- 팀 구성을 한 번에 저장한다. 중간에 실패하면 모두 취소된다.
-- p_teams는 팀별 참가자 id 배열의 배열이다. 예: [["id1","id2"],["id3"]]. 순서대로 1팀, 2팀이 된다.
-- 쓰기 테이블에 직접 권한을 주지 않으려고 security definer로 두고, 안에서 강사와 세션 소유를 확인한다.
create function public.publish_team_build(p_session_id uuid, p_mode text, p_teams jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_team jsonb;
  v_all uuid[] := '{}';
  v_build uuid;
  v_team_id uuid;
  v_number int := 0;
  v_found int;
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  perform 1
  from public.class_sessions s
  where s.id = p_session_id
    and s.teacher_id = v_uid
    and s.status = 'open'
    and s.expires_at > now()
    and s.team_building_started_at is not null;
  if not found then
    raise exception 'session_not_ready';
  end if;

  if p_mode not in ('all', 'teams') then
    raise exception 'invalid_mode';
  end if;
  if p_teams is null or jsonb_typeof(p_teams) <> 'array' or jsonb_array_length(p_teams) = 0 then
    raise exception 'invalid_teams';
  end if;
  if p_mode = 'all' and jsonb_array_length(p_teams) <> 1 then
    raise exception 'invalid_teams';
  end if;

  for v_team in select value from jsonb_array_elements(p_teams) loop
    if jsonb_typeof(v_team) <> 'array' or jsonb_array_length(v_team) = 0 then
      raise exception 'empty_team';
    end if;
    v_all := v_all || array(select e::uuid from jsonb_array_elements_text(v_team) e);
  end loop;

  if cardinality(v_all) <> (select count(distinct x) from unnest(v_all) x) then
    raise exception 'duplicate_member';
  end if;

  select count(*) into v_found
  from public.session_participants sp
  where sp.session_id = p_session_id and sp.id = any (v_all);
  if v_found <> cardinality(v_all) then
    raise exception 'invalid_member';
  end if;

  delete from public.team_builds where session_id = p_session_id;
  insert into public.team_builds (session_id, mode) values (p_session_id, p_mode)
  returning id into v_build;

  for v_team in select value from jsonb_array_elements(p_teams) loop
    v_number := v_number + 1;
    insert into public.teams (build_id, number) values (v_build, v_number)
    returning id into v_team_id;
    insert into public.team_members (team_id, participant_id)
    select v_team_id, e::uuid from jsonb_array_elements_text(v_team) e;
  end loop;

  return v_build;
end;
$$;

-- 4. 게스트용 함수 ---------------------------------------------------------------
-- 이 게스트가 가장 최근에 참가한 열린 세션에서 자기 팀을 돌려준다. 다른 팀의 구성은 돌려주지 않는다.
-- out_stage: joining(아직 입장 중), building(팀을 만드는 중), unassigned(팀이 없음), assigned(팀이 있음)
-- 열린 세션에 참가한 적이 없으면 빈 결과다.
create function public.my_team()
returns table (
  out_stage text,
  out_mode text,
  out_team_number int,
  out_total int,
  out_members text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_participant_id uuid;
  v_session_id uuid;
  v_started timestamptz;
  v_build_id uuid;
  v_mode text;
  v_team_id uuid;
  v_number int;
begin
  if v_uid is null then
    return;
  end if;

  select sp.id, sp.session_id, s.team_building_started_at
  into v_participant_id, v_session_id, v_started
  from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.user_id = v_uid and s.status = 'open' and s.expires_at > now()
  order by sp.joined_at desc
  limit 1;
  if not found then
    return;
  end if;

  if v_started is null then
    return query select 'joining'::text, null::text, null::int, null::int, null::text[];
    return;
  end if;

  select b.id, b.mode into v_build_id, v_mode
  from public.team_builds b
  where b.session_id = v_session_id;
  if not found then
    return query select 'building'::text, null::text, null::int, null::int, null::text[];
    return;
  end if;

  select t.id, t.number into v_team_id, v_number
  from public.team_members m
  join public.teams t on t.id = m.team_id
  where m.participant_id = v_participant_id and t.build_id = v_build_id;
  if not found then
    return query select 'unassigned'::text, v_mode, null::int, null::int, null::text[];
    return;
  end if;

  return query
    select
      'assigned'::text,
      v_mode,
      v_number,
      (select count(*)::int from public.team_members m2 where m2.team_id = v_team_id),
      array(
        select sp2.nickname
        from public.team_members m3
        join public.session_participants sp2 on sp2.id = m3.participant_id
        where m3.team_id = v_team_id
        order by sp2.joined_at, sp2.nickname
      );
end;
$$;

-- 새 함수에는 anon과 authenticated의 EXECUTE가 기본으로 붙는다. 모두 거둔 뒤 필요한 역할에만 준다.
revoke all on function public.start_team_building(uuid) from public, anon, authenticated;
revoke all on function public.publish_team_build(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.my_team() from public, anon, authenticated;

grant execute on function public.start_team_building(uuid) to authenticated;
grant execute on function public.publish_team_build(uuid, text, jsonb) to authenticated;
grant execute on function public.my_team() to authenticated;
