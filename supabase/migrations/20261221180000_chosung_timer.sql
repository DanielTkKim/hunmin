-- 초성 놀이: 문제마다 10초 제한, 빠를수록 높은 점수(3, 2, 1점).

alter table public.play_runs
  add column opened_at timestamptz,
  add column buzzed_at timestamptz,
  add column points int not null default 0;

-- 점수 구간은 lib/chosung.ts의 pointsFor()와 같다.
create function private.chosung_points(p_opened timestamptz, p_at timestamptz)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
    when p_opened is null or p_at is null then 0
    when extract(epoch from (p_at - p_opened)) * 1000 >= 10000 then 0
    when extract(epoch from (p_at - p_opened)) * 1000 < 10000.0 / 3 then 3
    when extract(epoch from (p_at - p_opened)) * 1000 < 20000.0 / 3 then 2
    else 1
  end;
$$;
revoke all on function private.chosung_points(timestamptz, timestamptz) from public, anon, authenticated;

-- 화면의 시계가 서버와 달라도 되도록 남은 시간을 돌려준다. 버튼을 누른 동안에는 멈춘다.
create function private.chosung_remaining_ms(p_run public.play_runs)
returns int
language sql
volatile
set search_path = ''
as $$
  select greatest(0, 10000 - floor(extract(epoch from (
    coalesce(p_run.buzzed_at, clock_timestamp()) - p_run.opened_at
  )) * 1000))::int
  where p_run.opened_at is not null;
$$;
revoke all on function private.chosung_remaining_ms(public.play_runs) from public, anon, authenticated;

-- 말로 하기: 강사가 맞힌 학생을 고르면 그때까지 걸린 시간으로 점수를 준다.
create function public.chosung_award(p_run_id uuid, p_participant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs := private.my_play_run_for_update(p_run_id);
  v_points int := private.chosung_points(v_run.opened_at, clock_timestamp());
begin
  if v_run.mode <> 'talk' or v_run.phase <> 'open' or v_points = 0 then
    return;
  end if;
  perform 1 from public.session_participants
  where id = p_participant_id and session_id = v_run.session_id;
  if not found then
    raise exception 'participant_not_found';
  end if;
  perform private.add_point(p_participant_id, v_points);
  update public.play_runs set phase = 'revealed', winner_id = p_participant_id, points = v_points
  where id = p_run_id;
end;
$$;
revoke all on function public.chosung_award(uuid, uuid) from public, anon, authenticated;
grant execute on function public.chosung_award(uuid, uuid) to authenticated;

create or replace function public.chosung_next(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs := private.my_play_run_for_update(p_run_id);
  v_last boolean := v_run.position >= cardinality(v_run.words);
begin
  update public.play_runs set
    position = case when v_last then position else position + 1 end,
    phase = case when v_last then 'finished' else 'open' end,
    winner_id = null, buzzer_id = null, excluded = '{}', wrong_at = '{}',
    opened_at = clock_timestamp(), buzzed_at = null, points = 0
  where id = p_run_id;
end;
$$;

create or replace function public.chosung_judge(p_run_id uuid, p_correct boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs := private.my_play_run_for_update(p_run_id);
  v_points int;
begin
  if v_run.phase <> 'buzzed' or v_run.buzzer_id is null then
    return;
  end if;
  if p_correct then
    -- 점수는 버튼을 누른 시각으로 정한다. 판정에 걸린 시간은 세지 않는다.
    v_points := private.chosung_points(v_run.opened_at, v_run.buzzed_at);
    perform private.add_point(v_run.buzzer_id, v_points);
    update public.play_runs set phase = 'revealed', winner_id = buzzer_id, points = v_points
    where id = p_run_id;
  else
    -- 판정하는 동안 멈췄던 만큼 시작 시각을 밀어 남은 시간을 그대로 이어 간다.
    update public.play_runs
    set phase = 'open', excluded = excluded || buzzer_id, buzzer_id = null,
        opened_at = opened_at + (clock_timestamp() - buzzed_at), buzzed_at = null
    where id = p_run_id;
  end if;
end;
$$;

create or replace function public.add_play_score(p_participant_id uuid, p_delta int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;
  if p_delta not in (-1, 1) then
    raise exception 'invalid_delta';
  end if;
  select sp.session_id into v_session_id
  from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.id = p_participant_id and s.teacher_id = (select auth.uid())
    and s.status = 'open' and s.expires_at > now();
  if not found then
    raise exception 'participant_not_found';
  end if;

  perform private.add_point(p_participant_id, p_delta);
end;
$$;

create or replace function public.chosung_teacher_state(p_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs;
  v_word text;
begin
  if not (select private.is_admin()) or not exists (
    select 1 from public.class_sessions
    where id = p_session_id and teacher_id = (select auth.uid()) and status = 'open'
  ) then
    raise exception 'session_not_found';
  end if;
  select * into v_run from public.play_runs where session_id = p_session_id;
  v_word := v_run.words[v_run.position];

  return jsonb_build_object(
    'run', case when v_run.id is null then null else jsonb_build_object(
      'runId', v_run.id, 'mode', v_run.mode, 'phase', v_run.phase,
      'position', v_run.position, 'total', cardinality(v_run.words),
      'chosung', private.chosung(btrim(split_part(v_word, ',', 1))),
      'answers', case when v_run.phase = 'revealed' then string_to_array(v_word, ', ') end,
      'points', v_run.points,
    'remainingMs', private.chosung_remaining_ms(v_run), 'winnerId', v_run.winner_id, 'buzzerId', v_run.buzzer_id,
      'winnerName', (select nickname from public.session_participants where id = v_run.winner_id),
      'buzzerName', (select nickname from public.session_participants where id = v_run.buzzer_id)
    ) end,
    'scores', coalesce((
      select jsonb_agg(jsonb_build_object('participantId', ps.participant_id, 'score', ps.score))
      from public.play_scores ps
      join public.session_participants sp on sp.id = ps.participant_id
      where sp.session_id = p_session_id
    ), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('number', x.number, 'score', x.score) order by x.number)
      from (
        select t.number, coalesce(sum(ps.score), 0) as score
        from public.team_builds b
        join public.teams t on t.build_id = b.id
        join public.team_members m on m.team_id = t.id
        left join public.play_scores ps on ps.participant_id = m.participant_id
        where b.session_id = p_session_id and b.mode = 'teams'
        group by t.number
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.my_play()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.session_participants;
  v_run public.play_runs;
  v_word text;
begin
  select sp.* into v_me
  from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.user_id = (select auth.uid()) and s.status = 'open' and s.expires_at > now()
  order by sp.joined_at desc
  limit 1;
  if not found then
    return null;
  end if;
  select * into v_run from public.play_runs where session_id = v_me.session_id;
  if not found then
    return null;
  end if;
  v_word := v_run.words[v_run.position];

  return jsonb_build_object(
    'runId', v_run.id, 'mode', v_run.mode, 'phase', v_run.phase,
    'position', v_run.position, 'total', cardinality(v_run.words),
    'chosung', private.chosung(btrim(split_part(v_word, ',', 1))),
    'answers', case when v_run.phase = 'revealed' then string_to_array(v_word, ', ') end,
    'winnerName', (select nickname from public.session_participants where id = v_run.winner_id),
    'buzzerName', (select nickname from public.session_participants where id = v_run.buzzer_id),
    'points', v_run.points,
    'remainingMs', private.chosung_remaining_ms(v_run), 'isWinner', coalesce(v_run.winner_id = v_me.id, false),
    'isBuzzer', coalesce(v_run.buzzer_id = v_me.id, false),
    'excluded', v_me.id = any (v_run.excluded),
    'ranking', case when v_run.phase = 'finished' then coalesce((
      select jsonb_agg(jsonb_build_object('name', sp.nickname, 'score', coalesce(ps.score, 0))
                       order by coalesce(ps.score, 0) desc, sp.nickname)
      from public.session_participants sp
      left join public.play_scores ps on ps.participant_id = sp.id
      where sp.session_id = v_me.session_id
    ), '[]'::jsonb) end
  );
end;
$$;

create or replace function public.chosung_answer(p_run_id uuid, p_position int, p_text text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs;
  v_me uuid;
  v_points int;
begin
  select * into v_run from public.play_runs where id = p_run_id for update;
  select sp.id into v_me from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.session_id = v_run.session_id and sp.user_id = (select auth.uid())
    and s.status = 'open' and s.expires_at > now();
  if v_me is null or v_run.mode <> 'type' or v_run.phase <> 'open'
     or v_run.position <> p_position then
    return 'closed';
  end if;
  v_points := private.chosung_points(v_run.opened_at, clock_timestamp());
  if v_points = 0 then
    return 'timeout';
  end if;
  if coalesce((v_run.wrong_at ->> v_me::text)::timestamptz, '-infinity')
     > clock_timestamp() - interval '3 seconds' then
    return 'too_soon';
  end if;

  if exists (
    select 1 from unnest(string_to_array(v_run.words[v_run.position], ',')) as a(word)
    where replace(a.word, ' ', '') = regexp_replace(coalesce(p_text, ''), '\s', '', 'g')
  ) then
    perform private.add_point(v_me, v_points);
    update public.play_runs set phase = 'revealed', winner_id = v_me, points = v_points
    where id = p_run_id;
    return 'correct';
  end if;

  update public.play_runs
  set wrong_at = wrong_at || jsonb_build_object(v_me::text, clock_timestamp())
  where id = p_run_id;
  return 'wrong';
end;
$$;

create or replace function public.chosung_buzz(p_run_id uuid, p_position int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs;
  v_me uuid;
begin
  select * into v_run from public.play_runs where id = p_run_id for update;
  select sp.id into v_me from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.session_id = v_run.session_id and sp.user_id = (select auth.uid())
    and s.status = 'open' and s.expires_at > now();
  if v_me is null or v_run.mode <> 'buzz' or v_run.phase <> 'open'
     or v_run.position <> p_position or v_me = any (v_run.excluded)
     or private.chosung_points(v_run.opened_at, clock_timestamp()) = 0 then
    return;
  end if;
  update public.play_runs set phase = 'buzzed', buzzer_id = v_me, buzzed_at = clock_timestamp() where id = p_run_id;
end;
$$;
