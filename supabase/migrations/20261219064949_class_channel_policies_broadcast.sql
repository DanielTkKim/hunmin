-- 비공개 채널에 들어갈 때 Realtime이 broadcast 읽기 권한도 확인하는 것으로 보인다.
-- 접근 조건(그 세션의 강사 또는 참가자)은 그대로 두고 허용하는 메시지 종류에 broadcast를 더한다.

drop policy "class_channel_receive" on realtime.messages;
drop policy "class_channel_send" on realtime.messages;

create policy "class_channel_receive" on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      exists (
        select 1
        from public.class_sessions s
        where s.teacher_id = (select auth.uid())
          and (select realtime.topic()) = 'class:' || s.id::text
      )
      or exists (
        select 1
        from public.session_participants sp
        where sp.user_id = (select auth.uid())
          and (select realtime.topic()) = 'class:' || sp.session_id::text
      )
    )
  );

create policy "class_channel_send" on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      exists (
        select 1
        from public.class_sessions s
        where s.teacher_id = (select auth.uid())
          and (select realtime.topic()) = 'class:' || s.id::text
      )
      or exists (
        select 1
        from public.session_participants sp
        where sp.user_id = (select auth.uid())
          and (select realtime.topic()) = 'class:' || sp.session_id::text
      )
    )
  );
