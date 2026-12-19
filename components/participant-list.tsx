"use client"

import { useEffect, useState } from "react"

import { classChannelName } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"

type Participant = { user_id: string; nickname: string; joined_at: string }
type PresenceMeta = { nickname?: string }

// 접속 중인 학생 수와 별명을 실시간으로 보여 준다.
// 접속 중 여부는 Realtime Presence가, 지금까지 입장한 전체 명단은 session_participants가 알려 준다.
export function ParticipantList({ sessionId }: { sessionId: string }) {
  const [participants, setParticipants] = useState<Participant[]>([])
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set())
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    let cancelled = false

    const loadParticipants = async () => {
      const { data } = await supabase
        .from("session_participants")
        .select("user_id, nickname, joined_at")
        .eq("session_id", sessionId)
        .order("joined_at", { ascending: true })
      if (!cancelled && data) setParticipants(data)
    }

    // 채널은 비공개(private)다. 로그인한 사용자의 토큰을 먼저 realtime에 넘겨야 한다.
    const channel = supabase.channel(classChannelName(sessionId), {
      config: { private: true },
    })

    const start = async () => {
      await supabase.realtime.setAuth()
      if (cancelled) return

      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState<PresenceMeta>()
          setOnlineIds(new Set(Object.keys(state)))
        })
        // 방금 입장한 학생은 명단에 아직 없을 수 있어서 새로 불러온다.
        .on("presence", { event: "join" }, () => {
          void loadParticipants()
        })
        .subscribe((status) => {
          setConnected(status === "SUBSCRIBED")
        })
    }

    void loadParticipants()
    void start()

    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [sessionId])

  const online = participants.filter((p) => onlineIds.has(p.user_id))
  const offline = participants.filter((p) => !onlineIds.has(p.user_id))

  return (
    <section aria-labelledby="participants-title" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h2 id="participants-title" className="font-heading text-lg font-medium">
          지금 들어와 있는 학생{" "}
          <span data-testid="online-count" className="tabular-nums">
            {online.length}
          </span>
          명
        </h2>
        {!connected && (
          <span className="text-sm text-muted-foreground">연결하는 중...</span>
        )}
      </div>

      {online.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 들어온 학생이 없어요.</p>
      ) : (
        <ul data-testid="online-list" className="flex flex-wrap gap-2">
          {online.map((p) => (
            <li key={p.user_id} className="rounded-md bg-muted px-3 py-1.5 text-sm">
              {p.nickname}
            </li>
          ))}
        </ul>
      )}

      {offline.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm text-muted-foreground">나간 학생 {offline.length}명</h3>
          <ul data-testid="offline-list" className="flex flex-wrap gap-2">
            {offline.map((p) => (
              <li
                key={p.user_id}
                className="rounded-md border px-3 py-1.5 text-sm text-muted-foreground"
              >
                {p.nickname}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
