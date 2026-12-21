-- 초성 놀이(activity-play-spec.md).

-- 1. 단어 세트(강사 소유, 수업과 무관하게 남는다) ------------------------------------
-- words의 한 칸이 한 문제다. 함께 받는 정답은 쉼표로 이어 둔다(lib/chosung.ts가 검사한다).
create table public.chosung_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 50),
  words text[] not null check (cardinality(words) between 1 and 50),
  created_at timestamptz not null default now()
);
create index chosung_sets_owner_id_idx on public.chosung_sets (owner_id);

alter table public.chosung_sets enable row level security;
create policy "chosung_sets_owner" on public.chosung_sets
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_admin()))
  with check (owner_id = (select auth.uid()) and (select private.is_admin()));
revoke all on public.chosung_sets from anon, authenticated;
grant select, delete on public.chosung_sets to authenticated;
grant insert (title, words), update (title, words) on public.chosung_sets to authenticated;

-- 2. 진행 중인 놀이와 점수. 정답이 들어 있으므로 아무도 직접 읽거나 쓰지 못하고 함수로만 다룬다.
create table public.play_runs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.class_sessions (id) on delete cascade,
  mode text not null check (mode in ('talk', 'type', 'buzz')),
  words text[] not null,
  position int not null default 0,
  phase text not null default 'waiting'
    check (phase in ('waiting', 'open', 'buzzed', 'revealed', 'finished')),
  winner_id uuid references public.session_participants (id) on delete set null,
  buzzer_id uuid references public.session_participants (id) on delete set null,
  excluded uuid[] not null default '{}',
  -- 참가자 id별 마지막 오답 시각(3초 뒤에 다시 입력할 수 있다).
  wrong_at jsonb not null default '{}'
);

-- 점수는 놀이를 다시 시작해도 이어지고, 수업을 종료하면 참가자와 함께 지워진다.
create table public.play_scores (
  participant_id uuid primary key references public.session_participants (id) on delete cascade,
  score int not null default 0 check (score >= 0)
);

alter table public.play_runs enable row level security;
alter table public.play_scores enable row level security;
revoke all on public.play_runs, public.play_scores from anon, authenticated;

-- 3. 한 수업에 활동은 하나: 쓰기 활동이 시작되거나 수업이 닫히면 놀이를 지운다. ----------
create function private.delete_play_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'activity_runs' then
    delete from public.play_runs where session_id = new.session_id;
  elsif new.status <> 'open' then
    delete from public.play_runs where session_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.delete_play_run() from public, anon, authenticated;

create trigger activity_runs_delete_play_run
  after insert on public.activity_runs
  for each row execute function private.delete_play_run();
create trigger class_sessions_delete_play_run
  after update of status on public.class_sessions
  for each row execute function private.delete_play_run();

-- 4. 도우미 ------------------------------------------------------------------------
create function private.chosung(p_word text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(string_agg(
    case when ascii(c) between 44032 and 55203
      then substr('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', (ascii(c) - 44032) / 588 + 1, 1)
      else c
    end, '' order by n), '')
  from regexp_split_to_table(p_word, '') with ordinality as t(c, n);
$$;
revoke all on function private.chosung(text) from public, anon, authenticated;

-- 강사 자신의 열린 수업에 속한 놀이를 잠그고 돌려준다.
create function private.my_play_run_for_update(p_run_id uuid)
returns public.play_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs;
begin
  if not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;
  select r.* into v_run
  from public.play_runs r
  join public.class_sessions s on s.id = r.session_id
  where r.id = p_run_id and s.teacher_id = (select auth.uid())
    and s.status = 'open' and s.expires_at > now()
  for update of r;
  if not found then
    raise exception 'run_not_found';
  end if;
  return v_run;
end;
$$;
revoke all on function private.my_play_run_for_update(uuid) from public, anon, authenticated;

create function private.add_point(p_participant_id uuid, p_delta int)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.play_scores as ps (participant_id, score)
  values (p_participant_id, greatest(p_delta, 0))
  on conflict (participant_id) do update set score = greatest(ps.score + p_delta, 0);
$$;
revoke all on function private.add_point(uuid, int) from public, anon, authenticated;

-- 5. 강사 함수 ----------------------------------------------------------------------
create function public.start_chosung_run(p_session_id uuid, p_set_id uuid, p_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_words text[];
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;
  perform 1 from public.class_sessions s
  where s.id = p_session_id and s.teacher_id = v_uid
    and s.status = 'open' and s.expires_at > now()
  for update;
  if not found then
    raise exception 'session_not_found';
  end if;
  select words into v_words from public.chosung_sets where id = p_set_id and owner_id = v_uid;
  if not found then
    raise exception 'set_not_found';
  end if;
  if not exists (select 1 from public.session_participants where session_id = p_session_id) then
    raise exception 'no_students';
  end if;
  if p_mode <> 'talk' and not exists (
    select 1 from public.session_participants
    where session_id = p_session_id and user_id is not null
  ) then
    raise exception 'no_logged_in_students';
  end if;

  delete from public.activity_runs where session_id = p_session_id;
  delete from public.play_runs where session_id = p_session_id;
  insert into public.play_runs (session_id, mode, words) values (p_session_id, p_mode, v_words);
end;
$$;

create function public.chosung_next(p_run_id uuid)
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
    winner_id = null, buzzer_id = null, excluded = '{}', wrong_at = '{}'
  where id = p_run_id;
end;
$$;

create function public.chosung_reveal(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs := private.my_play_run_for_update(p_run_id);
begin
  if v_run.phase in ('open', 'buzzed') then
    update public.play_runs set phase = 'revealed' where id = p_run_id;
  end if;
end;
$$;

-- 버튼 방식: 먼저 누른 학생의 대답을 강사가 판정한다.
create function public.chosung_judge(p_run_id uuid, p_correct boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs := private.my_play_run_for_update(p_run_id);
begin
  if v_run.phase <> 'buzzed' or v_run.buzzer_id is null then
    return;
  end if;
  if p_correct then
    perform private.add_point(v_run.buzzer_id, 1);
    update public.play_runs set phase = 'revealed', winner_id = buzzer_id where id = p_run_id;
  else
    update public.play_runs
    set phase = 'open', excluded = excluded || buzzer_id, buzzer_id = null
    where id = p_run_id;
  end if;
end;
$$;

-- 강사가 점수를 직접 고친다. 말로 하기에서 문제가 열려 있을 때의 +1은 그 문제의 득점이다.
create function public.add_play_score(p_participant_id uuid, p_delta int)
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

  if p_delta = 1 then
    update public.play_runs set phase = 'revealed', winner_id = p_participant_id
    where session_id = v_session_id and mode = 'talk' and phase = 'open';
  end if;
  perform private.add_point(p_participant_id, p_delta);
end;
$$;

-- 강사 화면이 보는 상태. 정답은 득점자가 정해지거나 공개한 뒤에만 돌려준다(화면을 띄워 두기 때문).
create function public.chosung_teacher_state(p_session_id uuid)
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
      'winnerId', v_run.winner_id, 'buzzerId', v_run.buzzer_id,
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

-- 6. 학생 함수 ----------------------------------------------------------------------
create function public.my_play()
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
    'isWinner', coalesce(v_run.winner_id = v_me.id, false),
    'isBuzzer', coalesce(v_run.buzzer_id = v_me.id, false),
    'excluded', v_me.id = any (v_run.excluded),
    'ranking', case when v_run.phase = 'finished' then coalesce((
      select jsonb_agg(jsonb_build_object('name', sp.nickname, 'score', ps.score)
                       order by ps.score desc, sp.nickname)
      from public.play_scores ps
      join public.session_participants sp on sp.id = ps.participant_id
      where sp.session_id = v_me.session_id
    ), '[]'::jsonb) end
  );
end;
$$;

-- 입력 방식. 놀이 행을 잠그므로 서버에 먼저 도착한 정답 하나만 득점한다.
-- 오답 시각을 남겨야 하므로 예외 대신 결과 문자열을 돌려준다.
create function public.chosung_answer(p_run_id uuid, p_position int, p_text text)
returns text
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
  if v_me is null or v_run.mode <> 'type' or v_run.phase <> 'open'
     or v_run.position <> p_position then
    return 'closed';
  end if;
  if coalesce((v_run.wrong_at ->> v_me::text)::timestamptz, '-infinity')
     > clock_timestamp() - interval '3 seconds' then
    return 'too_soon';
  end if;

  if exists (
    select 1 from unnest(string_to_array(v_run.words[v_run.position], ',')) as a(word)
    where replace(a.word, ' ', '') = regexp_replace(coalesce(p_text, ''), '\s', '', 'g')
  ) then
    perform private.add_point(v_me, 1);
    update public.play_runs set phase = 'revealed', winner_id = v_me where id = p_run_id;
    return 'correct';
  end if;

  update public.play_runs
  set wrong_at = wrong_at || jsonb_build_object(v_me::text, clock_timestamp())
  where id = p_run_id;
  return 'wrong';
end;
$$;

create function public.chosung_buzz(p_run_id uuid, p_position int)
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
     or v_run.position <> p_position or v_me = any (v_run.excluded) then
    return;
  end if;
  update public.play_runs set phase = 'buzzed', buzzer_id = v_me where id = p_run_id;
end;
$$;

revoke all on function public.start_chosung_run(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.chosung_next(uuid) from public, anon, authenticated;
revoke all on function public.chosung_reveal(uuid) from public, anon, authenticated;
revoke all on function public.chosung_judge(uuid, boolean) from public, anon, authenticated;
revoke all on function public.add_play_score(uuid, int) from public, anon, authenticated;
revoke all on function public.chosung_teacher_state(uuid) from public, anon, authenticated;
revoke all on function public.my_play() from public, anon, authenticated;
revoke all on function public.chosung_answer(uuid, int, text) from public, anon, authenticated;
revoke all on function public.chosung_buzz(uuid, int) from public, anon, authenticated;
grant execute on function public.start_chosung_run(uuid, uuid, text) to authenticated;
grant execute on function public.chosung_next(uuid) to authenticated;
grant execute on function public.chosung_reveal(uuid) to authenticated;
grant execute on function public.chosung_judge(uuid, boolean) to authenticated;
grant execute on function public.add_play_score(uuid, int) to authenticated;
grant execute on function public.chosung_teacher_state(uuid) to authenticated;
grant execute on function public.my_play() to authenticated;
grant execute on function public.chosung_answer(uuid, int, text) to authenticated;
grant execute on function public.chosung_buzz(uuid, int) to authenticated;
