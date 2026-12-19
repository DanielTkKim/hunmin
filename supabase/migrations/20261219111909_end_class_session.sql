-- 수업 종료: 세션을 닫고, 이번 수업에 참여한 학생의 기록을 모두 지운다.
-- 지우는 것: 참가자(별명 포함), 팀 구성(team_builds, teams, team_members).
-- 남기는 것: 닫힌 세션 한 줄(학생 정보 없음)과 학생 기기의 익명 계정. 익명 계정에는 별명이 없고,
-- 남겨 두어야 같은 기기가 다음 수업에 다시 들어올 수 있다(계정이 지워진 토큰으로는 입장이 실패한다).
-- 한 트랜잭션이라 중간에 실패하면 닫히지도 지워지지도 않는다.
create function public.end_class_session(p_session_id uuid)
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

  delete from public.session_participants where session_id = p_session_id;
  get diagnostics v_deleted = row_count;

  return v_deleted;
end;
$$;

revoke all on function public.end_class_session(uuid) from public, anon, authenticated;
grant execute on function public.end_class_session(uuid) to authenticated;
