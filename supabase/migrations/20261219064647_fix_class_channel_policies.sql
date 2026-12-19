-- 게스트가 비공개 채널(class:<세션 id>)에 들어갈 때 "Unauthorized: You do not have permissions
-- to read from this Channel topic" 오류가 났다. Realtime 문서의 형태에 맞춰 정책을 다시 만든다.
-- (extension 비교를 서브쿼리로 감싸지 않고 realtime.messages.extension을 그대로 쓴다.)

drop policy "class_channel_receive" on realtime.messages;
drop policy "class_channel_send" on realtime.messages;

create policy "class_channel_receive" on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension in ('presence')
    and private.can_use_class_channel((select realtime.topic()))
  );

create policy "class_channel_send" on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension in ('presence')
    and private.can_use_class_channel((select realtime.topic()))
  );
