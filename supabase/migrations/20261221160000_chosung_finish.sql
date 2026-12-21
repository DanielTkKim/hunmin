-- 초성 놀이: 중간에 끝내기와, 점수가 없는 학생까지 나오는 최종 순위.

create function public.chosung_finish(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.play_runs := private.my_play_run_for_update(p_run_id);
begin
  update public.play_runs set phase = 'finished', buzzer_id = null where id = v_run.id;
end;
$$;
revoke all on function public.chosung_finish(uuid) from public, anon, authenticated;
grant execute on function public.chosung_finish(uuid) to authenticated;

create or replace function public.my_play()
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
      select jsonb_agg(jsonb_build_object('name', sp.nickname, 'score', coalesce(ps.score, 0))
                       order by coalesce(ps.score, 0) desc, sp.nickname)
      from public.session_participants sp
      left join public.play_scores ps on ps.participant_id = sp.id
      where sp.session_id = v_me.session_id
    ), '[]'::jsonb) end
  );
end;
$$;

