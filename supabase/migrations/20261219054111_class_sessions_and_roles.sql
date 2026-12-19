-- 로그인 스펙(login-spec.md): 강사 역할, 수업 세션, 게스트 참가자.
-- 게스트는 Supabase 익명 로그인(is_anonymous)으로 들어온다. 익명 사용자도 Postgres 역할은
-- authenticated이므로, 역할만 보고 허용하지 않고 profiles.role과 JWT의 is_anonymous로 구분한다.

-- 1. 강사 구분 ---------------------------------------------------------------
-- role은 운영자가 SQL로만 바꾼다. 아래 grant에서 role 컬럼의 UPDATE 권한은 주지 않는다.
alter table public.profiles
  add column role text not null default 'student'
  constraint profiles_role_check check (role in ('admin', 'student'));

-- RLS 정책과 realtime 정책이 쓰는 보조 함수는 API에 노출되지 않는 private 스키마에 둔다.
-- security invoker이므로 profiles의 RLS(본인 행만 읽기)가 그대로 적용된다.
create function private.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

-- 2. 수업 세션 ---------------------------------------------------------------
create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  -- 입장 토큰: 암호학적 난수 uuid 두 개를 이어 붙인 64자 hex.
  join_token text not null unique
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'open' check (status in ('open', 'closed')),
  expires_at timestamptz not null default now() + interval '12 hours',
  created_at timestamptz not null default now()
);

-- 강사 한 명당 열린 세션은 하나만 둔다.
create unique index class_sessions_one_open_per_teacher
  on public.class_sessions (teacher_id)
  where status = 'open';

alter table public.class_sessions enable row level security;

create policy "class_sessions_select_own" on public.class_sessions
  for select
  to authenticated
  using ((select auth.uid()) = teacher_id and (select private.is_admin()));

create policy "class_sessions_insert_own" on public.class_sessions
  for insert
  to authenticated
  with check ((select auth.uid()) = teacher_id and (select private.is_admin()));

create policy "class_sessions_update_own" on public.class_sessions
  for update
  to authenticated
  using ((select auth.uid()) = teacher_id and (select private.is_admin()))
  with check ((select auth.uid()) = teacher_id and (select private.is_admin()));

revoke all on public.class_sessions from anon, authenticated;
grant select on public.class_sessions to authenticated;
grant insert (teacher_id) on public.class_sessions to authenticated;
grant update (status, join_token) on public.class_sessions to authenticated;

-- 3. 세션 참가자 -------------------------------------------------------------
create table public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  joined_at timestamptz not null default now(),
  unique (session_id, user_id)
);

-- 같은 세션에서 별명은 대소문자를 구분하지 않고 중복될 수 없다.
create unique index session_participants_nickname_unique
  on public.session_participants (session_id, lower(nickname));

-- 본인 행을 찾는 정책과 my_class_session()이 쓴다.
create index session_participants_user_id_idx
  on public.session_participants (user_id);

alter table public.session_participants enable row level security;

-- 강사는 자기 세션의 참가자를, 게스트는 자기 행만 읽는다.
-- 쓰기는 join_class_session()만 한다. 직접 INSERT, UPDATE, DELETE는 열지 않는다.
create policy "session_participants_select_teacher" on public.session_participants
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.class_sessions s
      where s.id = session_participants.session_id
        and s.teacher_id = (select auth.uid())
    )
  );

create policy "session_participants_select_own" on public.session_participants
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.session_participants from anon, authenticated;
grant select on public.session_participants to authenticated;

-- 4. 강사용 함수 (security invoker: RLS와 컬럼 권한이 그대로 적용된다) -----------
-- 열린 세션이 있으면 그것을, 없으면 새로 만든다. 12시간이 지난 세션은 먼저 닫는다.
create function public.start_class_session()
returns public.class_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.class_sessions;
begin
  update public.class_sessions
  set status = 'closed'
  where teacher_id = v_uid and status = 'open' and expires_at <= now();

  select * into v_row
  from public.class_sessions
  where teacher_id = v_uid and status = 'open';
  if found then
    return v_row;
  end if;

  -- 강사가 아니면 RLS의 with check에서 막힌다.
  insert into public.class_sessions (teacher_id) values (v_uid) returning * into v_row;
  return v_row;
end;
$$;

-- 토큰을 새로 만든다. 이전 토큰은 바로 무효가 되고 이미 입장한 학생은 그대로다.
create function public.rotate_class_session_token(p_session_id uuid)
returns public.class_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.class_sessions;
begin
  update public.class_sessions
  set join_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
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

-- 5. 게스트용 함수 (security definer) ------------------------------------------
-- 게스트는 class_sessions를 직접 읽을 수 없으므로 토큰 검증은 이 함수들이 대신한다.
-- 모두 auth.uid()와 is_anonymous를 확인하고, 필요한 역할에만 EXECUTE를 준다.

-- 토큰이 열린 세션의 것인지만 알려 준다. 로그인 전(anon)에도 부를 수 있다.
create function public.class_session_is_open(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_sessions s
    where s.join_token = p_token and s.status = 'open' and s.expires_at > now()
  );
$$;

-- 별명으로 입장한다. 이미 이 세션의 참가자이면 기존 별명을 돌려준다(재접속).
-- 오류는 메시지로 구분한다: not_guest, invalid_nickname, session_closed, nickname_taken.
create function public.join_class_session(p_token text, p_nickname text)
returns table (out_session_id uuid, out_nickname text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nick text := btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g'));
  v_session_id uuid;
begin
  if v_uid is null
     or not coalesce((((select auth.jwt()) ->> 'is_anonymous'))::boolean, false) then
    raise exception 'not_guest';
  end if;

  select s.id into v_session_id
  from public.class_sessions s
  where s.join_token = p_token and s.status = 'open' and s.expires_at > now();
  if not found then
    raise exception 'session_closed';
  end if;

  -- 같은 기기로 다시 들어오면 별명을 새로 받지 않고 기존 별명을 돌려준다.
  return query
    select sp.session_id, sp.nickname
    from public.session_participants sp
    where sp.session_id = v_session_id and sp.user_id = v_uid;
  if found then
    return;
  end if;

  if char_length(v_nick) not between 1 and 20
     or v_nick !~ '^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ ]+$' then
    raise exception 'invalid_nickname';
  end if;

  begin
    insert into public.session_participants (session_id, user_id, nickname)
    values (v_session_id, v_uid, v_nick);
  exception when unique_violation then
    raise exception 'nickname_taken';
  end;

  return query select v_session_id, v_nick;
end;
$$;

-- 이 토큰의 열린 세션에 이미 참가했다면 그 별명을 돌려준다. 없으면 빈 결과다.
create function public.resume_class_session(p_token text)
returns table (out_session_id uuid, out_nickname text)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.session_id, sp.nickname
  from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.user_id = (select auth.uid())
    and s.join_token = p_token
    and s.status = 'open'
    and s.expires_at > now();
$$;

-- 이 게스트가 가장 최근에 참가한 세션과 별명, 그 세션이 아직 열려 있는지를 돌려준다.
create function public.my_class_session()
returns table (out_session_id uuid, out_nickname text, out_is_open boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.session_id, sp.nickname, (s.status = 'open' and s.expires_at > now())
  from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.user_id = (select auth.uid())
  order by sp.joined_at desc
  limit 1;
$$;

-- Supabase는 새 함수에 anon과 authenticated의 EXECUTE를 기본으로 준다. 모두 거둔 뒤 필요한 역할에만 다시 준다.
revoke all on function public.start_class_session() from public, anon, authenticated;
revoke all on function public.rotate_class_session_token(uuid) from public, anon, authenticated;
revoke all on function public.class_session_is_open(text) from public, anon, authenticated;
revoke all on function public.join_class_session(text, text) from public, anon, authenticated;
revoke all on function public.resume_class_session(text) from public, anon, authenticated;
revoke all on function public.my_class_session() from public, anon, authenticated;

grant execute on function public.start_class_session() to authenticated;
grant execute on function public.rotate_class_session_token(uuid) to authenticated;
grant execute on function public.class_session_is_open(text) to anon, authenticated;
grant execute on function public.join_class_session(text, text) to authenticated;
grant execute on function public.resume_class_session(text) to authenticated;
grant execute on function public.my_class_session() to authenticated;

-- 6. 실시간 접속 현황(Presence) 채널 권한 ---------------------------------------
-- 채널 이름은 class:<세션 id>. 그 세션의 강사와 참가자만 들어올 수 있다.
create function private.can_use_class_channel(p_topic text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.class_sessions s
    where s.teacher_id = (select auth.uid()) and p_topic = 'class:' || s.id::text
  ) or exists (
    select 1 from public.session_participants sp
    where sp.user_id = (select auth.uid()) and p_topic = 'class:' || sp.session_id::text
  );
$$;

revoke all on function private.can_use_class_channel(text) from public, anon, authenticated;
grant execute on function private.can_use_class_channel(text) to authenticated;

create policy "class_channel_receive" on realtime.messages
  for select
  to authenticated
  using (
    (select realtime.messages.extension) = 'presence'
    and private.can_use_class_channel((select realtime.topic()))
  );

create policy "class_channel_send" on realtime.messages
  for insert
  to authenticated
  with check (
    (select realtime.messages.extension) = 'presence'
    and private.can_use_class_channel((select realtime.topic()))
  );
