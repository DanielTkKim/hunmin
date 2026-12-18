-- profiles: Auth 사용자 한 명당 한 행. 표시 이름만 본인이 수정할 수 있다.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 본인 행만 읽을 수 있다. UPDATE는 먼저 SELECT가 가능해야 하므로 이 정책이 필요하다.
create policy "profiles_select_own" on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- 본인 행만 수정할 수 있고, id를 다른 사용자로 바꿀 수 없다.
create policy "profiles_update_own" on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Data API 접근 권한은 필요한 최소 범위만 준다.
-- INSERT와 DELETE는 허용하지 않고, UPDATE는 display_name 열만 허용한다.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- updated_at은 애플리케이션이 아니라 데이터베이스가 갱신한다. created_at은 고정한다.
create function public.set_profiles_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

-- 새 Auth 사용자가 생기면 프로필을 만든다. 이메일은 이때 한 번만 복사한다.
-- security definer가 필요하므로 API에 노출되지 않는 private 스키마에 둔다.
create schema if not exists private;

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''));
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 이미 있는 Auth 사용자에게도 프로필을 채운다. 시각은 이 마이그레이션을 적용하는 시점이다.
insert into public.profiles (id, email)
select id, coalesce(email, '')
from auth.users
on conflict (id) do nothing;
