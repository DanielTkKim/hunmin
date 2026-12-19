-- 단어 순서에 맞춰 문장 쓰기(activity-write-spec.md): 문제 세트와 활동 진행.

-- 1. 문제 세트(강사 소유, 수업과 무관하게 남는다) -------------------------------------
create table public.question_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index question_sets_owner_id_idx on public.question_sets (owner_id);

create table public.set_questions (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.question_sets (id) on delete cascade,
  position int not null check (position >= 1),
  words text[] not null check (cardinality(words) between 1 and 20),
  grammar text check (grammar is null or char_length(grammar) between 1 and 50),
  unique (set_id, position)
);

alter table public.question_sets enable row level security;
alter table public.set_questions enable row level security;

-- 강사는 자기 세트만 읽고 지운다. 만들고 고치는 일은 save_question_set()만 한다.
create policy "question_sets_select_owner" on public.question_sets
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "question_sets_delete_owner" on public.question_sets
  for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "set_questions_select_owner" on public.set_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.question_sets s
      where s.id = set_questions.set_id and s.owner_id = (select auth.uid())
    )
  );

revoke all on public.question_sets, public.set_questions from anon, authenticated;
grant select, delete on public.question_sets to authenticated;
grant select on public.set_questions to authenticated;

-- 2. 진행 중인 활동(수업에 묶이고 수업 종료 때 지워진다) --------------------------------
create table public.activity_runs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.class_sessions (id) on delete cascade,
  kind text not null check (kind in ('word_order')),
  status text not null default 'collecting' check (status in ('collecting', 'revealed')),
  started_at timestamptz not null default now()
);

-- 세트의 복사본이다. 세트를 고치거나 지워도 진행 중인 활동은 그대로다.
create table public.activity_questions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.activity_runs (id) on delete cascade,
  position int not null check (position >= 1),
  words text[] not null,
  grammar text,
  unique (run_id, position)
);

-- 행이 있으면 제출한 상태다. 제출을 취소하면 행을 지운다(답은 남긴다).
create table public.activity_submissions (
  run_id uuid not null references public.activity_runs (id) on delete cascade,
  participant_id uuid not null references public.session_participants (id) on delete cascade,
  submitted_at timestamptz not null default now(),
  primary key (run_id, participant_id)
);

create table public.activity_answers (
  question_id uuid not null references public.activity_questions (id) on delete cascade,
  participant_id uuid not null references public.session_participants (id) on delete cascade,
  answer_text text not null check (char_length(answer_text) <= 200),
  primary key (question_id, participant_id)
);
create index activity_answers_participant_id_idx on public.activity_answers (participant_id);
create index activity_submissions_participant_id_idx on public.activity_submissions (participant_id);

alter table public.activity_runs enable row level security;
alter table public.activity_questions enable row level security;
alter table public.activity_submissions enable row level security;
alter table public.activity_answers enable row level security;

-- 강사는 자기 세션의 활동과 문제를 읽는다. 제출 현황과 답은 함수로만 본다(답은 결과를 연 뒤에만).
create policy "activity_runs_select_teacher" on public.activity_runs
  for select to authenticated
  using (
    exists (
      select 1 from public.class_sessions s
      where s.id = activity_runs.session_id and s.teacher_id = (select auth.uid())
    )
  );

create policy "activity_questions_select_teacher" on public.activity_questions
  for select to authenticated
  using (
    exists (
      select 1
      from public.activity_runs r
      join public.class_sessions s on s.id = r.session_id
      where r.id = activity_questions.run_id and s.teacher_id = (select auth.uid())
    )
  );

revoke all on public.activity_runs, public.activity_questions,
  public.activity_submissions, public.activity_answers from anon, authenticated;
grant select on public.activity_runs, public.activity_questions to authenticated;

-- 3. 도우미: 이 활동에서 지금 사용자의 참가자 id (열린 수업의 참가자가 아니면 null) ----------
create function private.run_participant(p_run_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select sp.id
  from public.activity_runs r
  join public.class_sessions s on s.id = r.session_id
  join public.session_participants sp on sp.session_id = r.session_id
  where r.id = p_run_id
    and s.status = 'open'
    and s.expires_at > now()
    and sp.user_id = (select auth.uid())
$$;

-- 4. 강사용 함수 -----------------------------------------------------------------
-- 문제 세트를 만들거나 고친다. p_set_id가 null이면 새로 만든다.
-- p_questions는 [{"words": ["티엔 씨", "3급"], "grammar": "-더니"}, ...] 이고 순서대로 1번, 2번이 된다.
-- 한도는 lib/word-order.ts의 LIMITS와 같다. 하나라도 어긋나면 전부 취소한다.
create function public.save_question_set(p_set_id uuid, p_title text, p_questions jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_set uuid;
  v_q jsonb;
  v_pos int := 0;
  v_words text[];
  v_w text;
  v_grammar text;
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  if char_length(v_title) not between 1 and 50
     or p_questions is null
     or coalesce(jsonb_typeof(p_questions), '') <> 'array'
     or jsonb_array_length(p_questions) not between 1 and 30 then
    raise exception 'invalid_set';
  end if;

  if p_set_id is null then
    if (select count(*) from public.question_sets where owner_id = v_uid) >= 50 then
      raise exception 'too_many_sets';
    end if;
    insert into public.question_sets (owner_id, title) values (v_uid, v_title)
    returning id into v_set;
  else
    update public.question_sets
    set title = v_title, updated_at = now()
    where id = p_set_id and owner_id = v_uid
    returning id into v_set;
    if not found then
      raise exception 'set_not_found';
    end if;
    delete from public.set_questions where set_id = v_set;
  end if;

  for v_q in select value from jsonb_array_elements(p_questions) loop
    v_pos := v_pos + 1;
    if coalesce(jsonb_typeof(v_q), '') <> 'object'
       or coalesce(jsonb_typeof(v_q -> 'words'), '') <> 'array' then
      raise exception 'invalid_set';
    end if;

    v_words := '{}';
    for v_w in select value from jsonb_array_elements_text(v_q -> 'words') loop
      v_w := btrim(regexp_replace(v_w, '\s+', ' ', 'g'));
      if char_length(v_w) not between 1 and 30 then
        raise exception 'invalid_set';
      end if;
      v_words := v_words || v_w;
    end loop;
    if cardinality(v_words) not between 1 and 20 then
      raise exception 'invalid_set';
    end if;

    v_grammar := nullif(btrim(regexp_replace(coalesce(v_q ->> 'grammar', ''), '\s+', ' ', 'g')), '');
    if v_grammar is not null and char_length(v_grammar) > 50 then
      raise exception 'invalid_set';
    end if;

    insert into public.set_questions (set_id, position, words, grammar)
    values (v_set, v_pos, v_words, v_grammar);
  end loop;

  return v_set;
end;
$$;

-- 세트의 문제를 복사해서 활동을 시작한다. 이 수업의 이전 활동은 지운다.
create function public.start_word_order_run(p_session_id uuid, p_set_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_run uuid;
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  perform 1
  from public.class_sessions s
  where s.id = p_session_id
    and s.teacher_id = v_uid
    and s.status = 'open'
    and s.expires_at > now();
  if not found then
    raise exception 'session_not_found';
  end if;

  perform 1 from public.question_sets qs where qs.id = p_set_id and qs.owner_id = v_uid;
  if not found then
    raise exception 'set_not_found';
  end if;
  perform 1 from public.set_questions sq where sq.set_id = p_set_id;
  if not found then
    raise exception 'empty_set';
  end if;

  delete from public.activity_runs where session_id = p_session_id;
  insert into public.activity_runs (session_id, kind) values (p_session_id, 'word_order')
  returning id into v_run;

  insert into public.activity_questions (run_id, position, words, grammar)
  select v_run, sq.position, sq.words, sq.grammar
  from public.set_questions sq
  where sq.set_id = p_set_id;

  return v_run;
end;
$$;

-- 결과를 연다. 이 뒤로는 학생이 제출, 취소, 수정을 할 수 없다.
create function public.reveal_run(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  update public.activity_runs r
  set status = 'revealed'
  from public.class_sessions s
  where r.id = p_run_id
    and s.id = r.session_id
    and s.teacher_id = v_uid
    and s.status = 'open';
  if not found then
    raise exception 'run_not_found';
  end if;
end;
$$;

-- 제출한 학생의 참가자 id. 답의 내용은 돌려주지 않는다.
create function public.run_progress(p_run_id uuid)
returns table (out_participant_id uuid, out_submitted_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  perform 1
  from public.activity_runs r
  join public.class_sessions s on s.id = r.session_id
  where r.id = p_run_id and s.teacher_id = v_uid;
  if not found then
    raise exception 'run_not_found';
  end if;

  return query
    select sub.participant_id, sub.submitted_at
    from public.activity_submissions sub
    where sub.run_id = p_run_id;
end;
$$;

-- 결과. 결과를 연 뒤에만 돌려주고, 제출한 학생의 답만 나온다.
create function public.run_results(p_run_id uuid)
returns table (out_question_id uuid, out_participant_id uuid, out_answer_text text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status text;
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  select r.status into v_status
  from public.activity_runs r
  join public.class_sessions s on s.id = r.session_id
  where r.id = p_run_id and s.teacher_id = v_uid;
  if not found then
    raise exception 'run_not_found';
  end if;
  if v_status <> 'revealed' then
    raise exception 'not_revealed';
  end if;

  return query
    select a.question_id, a.participant_id, a.answer_text
    from public.activity_answers a
    join public.activity_questions q on q.id = a.question_id and q.run_id = p_run_id
    join public.activity_submissions sub
      on sub.run_id = p_run_id and sub.participant_id = a.participant_id;
end;
$$;

-- 5. 학생(게스트)용 함수 -----------------------------------------------------------
-- 자기 수업의 활동. 문제와 자기 제출 상태, 자기가 쓴 답만 돌려준다. 다른 학생의 답은 돌려주지 않는다.
create function public.my_activity()
returns table (
  out_run_id uuid,
  out_status text,
  out_submitted boolean,
  out_questions jsonb,
  out_answers jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_participant uuid;
  v_session uuid;
  v_run uuid;
  v_status text;
begin
  if v_uid is null then
    return;
  end if;

  select sp.id, sp.session_id into v_participant, v_session
  from public.session_participants sp
  join public.class_sessions s on s.id = sp.session_id
  where sp.user_id = v_uid and s.status = 'open' and s.expires_at > now()
  order by sp.joined_at desc
  limit 1;
  if not found then
    return;
  end if;

  select r.id, r.status into v_run, v_status
  from public.activity_runs r
  where r.session_id = v_session;
  if not found then
    return;
  end if;

  return query
    select
      v_run,
      v_status,
      exists (
        select 1 from public.activity_submissions sub
        where sub.run_id = v_run and sub.participant_id = v_participant
      ),
      (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('id', q.id, 'position', q.position, 'words', to_jsonb(q.words), 'grammar', q.grammar)
            order by q.position
          ),
          '[]'::jsonb
        )
        from public.activity_questions q
        where q.run_id = v_run
      ),
      (
        select coalesce(jsonb_object_agg(a.question_id::text, a.answer_text), '{}'::jsonb)
        from public.activity_answers a
        join public.activity_questions q on q.id = a.question_id
        where q.run_id = v_run and a.participant_id = v_participant
      );
end;
$$;

-- 문제 전체의 답을 한 번에 낸다. 이미 냈으면 덮어쓴다. p_answers는 {"문제 id": "답", ...}이다.
create function public.submit_answers(p_run_id uuid, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_participant uuid := private.run_participant(p_run_id);
  v_status text;
  v_key text;
  v_val text;
begin
  if v_participant is null then
    raise exception 'run_not_found';
  end if;

  -- 결과를 여는 순간과 겹치지 않게 활동 행을 잠근다.
  select r.status into v_status from public.activity_runs r where r.id = p_run_id for share;
  if v_status <> 'collecting' then
    raise exception 'run_closed';
  end if;

  if p_answers is null or coalesce(jsonb_typeof(p_answers), '') <> 'object' then
    raise exception 'invalid_answers';
  end if;

  for v_key, v_val in select key, value from jsonb_each_text(p_answers) loop
    if char_length(btrim(v_val)) > 200 then
      raise exception 'invalid_answers';
    end if;
    begin
      perform 1 from public.activity_questions q where q.id = v_key::uuid and q.run_id = p_run_id;
    exception when invalid_text_representation then
      raise exception 'invalid_answers';
    end;
    if not found then
      raise exception 'invalid_answers';
    end if;
  end loop;

  delete from public.activity_answers a
  using public.activity_questions q
  where a.question_id = q.id and q.run_id = p_run_id and a.participant_id = v_participant;

  insert into public.activity_answers (question_id, participant_id, answer_text)
  select q.id, v_participant, btrim(coalesce(p_answers ->> q.id::text, ''))
  from public.activity_questions q
  where q.run_id = p_run_id;

  insert into public.activity_submissions (run_id, participant_id)
  values (p_run_id, v_participant)
  on conflict (run_id, participant_id) do update set submitted_at = now();
end;
$$;

-- 제출을 취소한다. 쓴 답은 남기고, 제출한 상태만 풀린다.
create function public.cancel_submission(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_participant uuid := private.run_participant(p_run_id);
  v_status text;
begin
  if v_participant is null then
    raise exception 'run_not_found';
  end if;

  select r.status into v_status from public.activity_runs r where r.id = p_run_id for share;
  if v_status <> 'collecting' then
    raise exception 'run_closed';
  end if;

  delete from public.activity_submissions
  where run_id = p_run_id and participant_id = v_participant;
end;
$$;

-- 6. 수업 종료 때 활동 기록도 지운다 ---------------------------------------------------
create or replace function public.end_class_session(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_deleted int;
begin
  if v_uid is null or not (select private.is_admin()) then
    raise exception 'not_admin';
  end if;

  update public.class_sessions
  set status = 'closed'
  where id = p_session_id
    and teacher_id = v_uid
    and status = 'open';
  if not found then
    raise exception 'session_not_found';
  end if;

  delete from public.team_builds where session_id = p_session_id;
  delete from public.activity_runs where session_id = p_session_id;

  delete from public.session_participants where session_id = p_session_id;
  get diagnostics v_deleted = row_count;

  return v_deleted;
end;
$$;

-- 새 함수에는 anon과 authenticated의 EXECUTE가 기본으로 붙는다. 모두 거둔 뒤 필요한 역할에만 준다.
revoke all on function public.save_question_set(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.start_word_order_run(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reveal_run(uuid) from public, anon, authenticated;
revoke all on function public.run_progress(uuid) from public, anon, authenticated;
revoke all on function public.run_results(uuid) from public, anon, authenticated;
revoke all on function public.my_activity() from public, anon, authenticated;
revoke all on function public.submit_answers(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.cancel_submission(uuid) from public, anon, authenticated;

grant execute on function public.save_question_set(uuid, text, jsonb) to authenticated;
grant execute on function public.start_word_order_run(uuid, uuid) to authenticated;
grant execute on function public.reveal_run(uuid) to authenticated;
grant execute on function public.run_progress(uuid) to authenticated;
grant execute on function public.run_results(uuid) to authenticated;
grant execute on function public.my_activity() to authenticated;
grant execute on function public.submit_answers(uuid, jsonb) to authenticated;
grant execute on function public.cancel_submission(uuid) to authenticated;
