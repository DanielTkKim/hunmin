-- 로그인 토큰(JWT)에 profiles.role을 user_role 클레임으로 넣는 Custom Access Token Hook.
-- 서버가 화면마다 profiles를 조회하지 않고 토큰만 보고 강사 여부를 알 수 있게 한다.
--
-- 이 함수는 만들기만 해서는 동작하지 않는다. Supabase 대시보드의
-- Authentication > Hooks 에서 Custom Access Token을 이 함수로 지정해야 한다.
-- 지정하지 않아도 앱은 기존처럼 profiles를 조회해서 정상 동작한다(lib/admin-guard.ts).
--
-- 데이터 접근 통제(RLS, 함수 안의 private.is_admin())는 계속 profiles.role을 직접 본다.
-- 토큰의 클레임은 화면을 빨리 열기 위한 용도이고, 권한이 바뀌면 토큰을 새로 받을 때(최대 1시간) 반영된다.
create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  v_role text;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = (event ->> 'user_id')::uuid;

  -- profiles가 없는 계정은 학생으로 본다.
  v_claims := jsonb_set(v_claims, '{user_role}', to_jsonb(coalesce(v_role, 'student')));

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

-- 인증 서버(supabase_auth_admin)만 부를 수 있다. 앱 사용자(anon, authenticated)는 부를 수 없다.
revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
