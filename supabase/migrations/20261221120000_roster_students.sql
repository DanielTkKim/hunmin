-- 수업 없이 팀 나누기(team-building-spec.md §13): 강사가 미리 적어 두는 학생 목록.
-- 수업 세션과 무관하게 남는다. 결석 표시와 팀 구성은 DB에 두지 않는다.
create table public.roster_students (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 별명 규칙과 같다(lib/nickname.ts).
  name text not null check (
    char_length(name) between 1 and 20
    and name = btrim(name)
    and name ~ '^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ ]+$'
  ),
  position bigint generated always as identity,
  created_at timestamptz not null default now()
);

-- 한 강사의 목록 안에서 대소문자를 무시하고 유일하다. owner_id 조회에도 쓰인다.
create unique index roster_students_owner_name_key
  on public.roster_students (owner_id, lower(name));

alter table public.roster_students enable row level security;

create policy "roster_students_owner" on public.roster_students
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select private.is_admin()))
  with check (owner_id = (select auth.uid()) and (select private.is_admin()));

revoke all on public.roster_students from anon, authenticated;
grant select, delete on public.roster_students to authenticated;
grant insert (name), update (name) on public.roster_students to authenticated;
