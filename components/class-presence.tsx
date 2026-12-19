"use client"

import { useEffect, useState } from "react"

import { classChannelName } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"

// 이 학생이 수업에 접속해 있다고 강사 화면에 알린다.
// 탭을 닫거나 연결이 끊기면 Presence가 저절로 목록에서 뺀다.
export function ClassPresence({
  sessionId,
  userId,
  nickname,
}: {
  sessionId: string
  userId: string
  nickname: string
}) {
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    let cancelled = false

    const channel = supabase.channel(classChannelName(sessionId), {
      config: { private: true, presence: { key: userId } },
    })

    const start = async () => {
      await supabase.realtime.setAuth()
      if (cancelled) return

      channel.subscribe(async (status) => {
        setConnected(status === "SUBSCRIBED")
        if (status === "SUBSCRIBED") {
          await channel.track({ nickname })
        }
      })
    }
    void start()

    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [sessionId, userId, nickname])

  return (
    <p className="text-sm text-muted-foreground" aria-live="polite">
      {connected ? "선생님과 연결됐어요." : "연결하는 중..."}
    </p>
  )
}
