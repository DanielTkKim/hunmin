"use client"

import type { RealtimeChannel } from "@supabase/supabase-js"
import { useCallback, useEffect, useRef, useState } from "react"

import {
  ACTIVITY_CHANGED_EVENT,
  CLASS_ENDED_EVENT,
  classChannelName,
  SUBMISSION_CHANGED_EVENT,
  TEAM_CHANGED_EVENT,
  type Participant,
} from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"

// 강사 화면이 수업 채널에 붙어서, 지금까지 입장한 학생 명단과 접속 중인 학생을 알려 준다.
// 명단은 session_participants가, 접속 중 여부는 Realtime Presence가 알려 준다.
export function useClassChannel(
  sessionId: string,
  // 학생이 제출하거나 취소했다는 신호를 받으면 부른다(활동 진행 화면이 쓴다).
  options: { onSubmissionChanged?: () => void } = {}
) {
  const [participants, setParticipants] = useState<Participant[]>([])
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set())
  const [connected, setConnected] = useState(false)
  const channelRef = useRef<RealtimeChannel | null>(null)
  const reloadRef = useRef<() => Promise<void>>(async () => {})
  const submissionRef = useRef<(() => void) | undefined>(undefined)

  useEffect(() => {
    submissionRef.current = options.onSubmissionChanged
  }, [options.onSubmissionChanged])

  useEffect(() => {
    const supabase = createClient()
    let cancelled = false

    const loadParticipants = async () => {
      const { data } = await supabase
        .from("session_participants")
        .select("id, user_id, nickname, joined_at, added_by_teacher")
        .eq("session_id", sessionId)
        .order("joined_at", { ascending: true })
      if (!cancelled && data) setParticipants(data)
    }
    reloadRef.current = loadParticipants

    // 채널은 비공개(private)다. 로그인한 사용자의 토큰을 먼저 realtime에 넘겨야 한다.
    const channel = supabase.channel(classChannelName(sessionId), {
      config: { private: true },
    })
    channelRef.current = channel

    const start = async () => {
      await supabase.realtime.setAuth()
      if (cancelled) return

      channel
        .on("presence", { event: "sync" }, () => {
          setOnlineIds(new Set(Object.keys(channel.presenceState())))
        })
        // 방금 입장한 학생은 명단에 아직 없을 수 있어서 새로 불러온다.
        .on("presence", { event: "join" }, () => {
          void loadParticipants()
        })
        .on("broadcast", { event: SUBMISSION_CHANGED_EVENT }, () => {
          submissionRef.current?.()
        })
        .subscribe((status) => {
          setConnected(status === "SUBSCRIBED")
        })
    }

    void loadParticipants()
    void start()

    return () => {
      cancelled = true
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [sessionId])

  // 팀 구성이 바뀌었다고 학생 화면에 알린다. 학생 화면이 my_team()을 다시 불러온다.
  const notifyTeamChanged = useCallback(async () => {
    await channelRef.current?.send({
      type: "broadcast",
      event: TEAM_CHANGED_EVENT,
      payload: {},
    })
  }, [])

  // 수업이 끝난다고 학생 화면에 알린다. 수업을 끝내기 직전에 보낸다.
  const notifyClassEnded = useCallback(async () => {
    await channelRef.current?.send({
      type: "broadcast",
      event: CLASS_ENDED_EVENT,
      payload: {},
    })
  }, [])

  // 활동을 시작했거나 결과를 열었다고 학생 화면에 알린다. 학생 화면이 my_activity()를 다시 불러온다.
  const notifyActivityChanged = useCallback(async () => {
    await channelRef.current?.send({
      type: "broadcast",
      event: ACTIVITY_CHANGED_EVENT,
      payload: {},
    })
  }, [])

  // 강사가 학생을 직접 추가하거나 지운 뒤 명단을 다시 불러온다.
  const reload = useCallback(() => reloadRef.current(), [])

  return {
    participants,
    onlineIds,
    connected,
    notifyTeamChanged,
    notifyClassEnded,
    notifyActivityChanged,
    reload,
  }
}
