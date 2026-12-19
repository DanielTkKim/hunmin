-- 이전 정책으로도 게스트가 자기 채널(class:<세션 id>)에 들어가지 못했다
-- (Unauthorized: You do not have permissions to read from this Channel topic).
-- Realtime 문서의 예제처럼 보조 함수 호출 없이 정책 안에서 직접 조건을 푼다.
-- 강사는 자기 세션의 채널에, 참가자는 자기가 참가한 세션의 채널에만 들어올 수 있다.

drop policy "class_channel_receive" on realtime.messages;
drop policy "class_channel_send" on realtime.messages;

create policy "class_channel_receive" on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('presence')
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
    realtime.messages.extension in ('presence')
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

-- 더 이상 쓰지 않는다.
drop function private.can_use_class_channel(text);
