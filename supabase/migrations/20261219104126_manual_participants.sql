-- 강사가 직접 추가하는 학생. 기기가 없어서 로그인 계정(user_id)이 없다.
-- 휴대폰이 없는 학생을 넣거나, 학생 없이 팀 빌딩을 시험해 볼 때 쓴다.
alter table public.session_participants
  alter column user_id drop not null;

alter table public.session_participants
  add column added_by_teacher boolean not null default false;

-- 계정이 없는 참가자는 강사가 추가한 학생뿐이다. 게스트가 계정 없이 들어올 수는 없다.
alter table public.session_participants
  add constraint session_participants_manual_check
  check ((user_id is null) = added_by_teacher);

-- 별명 규칙과 중복 검사는 join_class_session()과 같다(세션 안에서 대소문자 무시 유일).
-- 하나라도 잘못되면 전부 취소한다. 한 번에 50명까지, 한 세션에 직접 추가한 학생은 100명까지다.
create function public.add_manual_participants(p_session_id uuid, p_nicknames text[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_raw text;
  v_nick text;
  v_count int := 0;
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

  if p_nicknames is null or cardinality(p_nicknames) not between 1 and 50 then
    raise exception 'invalid_nickname';
  end if;
  if (select count(*) from public.session_participants sp
      where sp.session_id = p_session_id and sp.added_by_teacher) + cardinality(p_nicknames) > 100 then
    raise exception 'too_many';
  end if;

  foreach v_raw in array p_nicknames loop
    v_nick := btrim(regexp_replace(coalesce(v_raw, ''), '\s+', ' ', 'g'));
    if char_length(v_nick) not between 1 and 20
       or v_nick !~ '^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ ]+$' then
      raise exception 'invalid_nickname';
    end if;

    begin
      insert into public.session_participants (session_id, user_id, nickname, added_by_teacher)
      values (p_session_id, null, v_nick, true);
    exception when unique_violation then
      raise exception 'nickname_taken';
    end;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 직접 추가한 학생만 지울 수 있다. 팀에 들어 있었다면 팀에서도 함께 빠진다.
create function public.remove_manual_participant(p_participant_id uuid)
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

  delete from public.session_participants sp
  using public.class_sessions s
  where sp.id = p_participant_id
    and sp.added_by_teacher
    and s.id = sp.session_id
    and s.teacher_id = v_uid
    and s.status = 'open';
  if not found then
    raise exception 'participant_not_found';
  end if;
end;
$$;

revoke all on function public.add_manual_participants(uuid, text[]) from public, anon, authenticated;
revoke all on function public.remove_manual_participant(uuid) from public, anon, authenticated;
grant execute on function public.add_manual_participants(uuid, text[]) to authenticated;
grant execute on function public.remove_manual_participant(uuid) to authenticated;
