"use client"

import { useEffect, useState } from "react"

import {
  CLASS_ENDED_EVENT,
  classChannelName,
  TEAM_CHANGED_EVENT,
  toMyTeam,
  type MyTeam,
} from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

// 학생의 수업 화면. 한 채널로 두 가지를 한다.
// 1) 접속해 있다고 강사 화면에 알린다(Presence). 탭을 닫거나 연결이 끊기면 저절로 빠진다.
// 2) 강사가 팀을 완료하면 신호를 받아 자기 팀을 다시 불러온다(Broadcast).
export function ClassLive({
  sessionId,
  userId,
  nickname,
  initialTeam,
}: {
  sessionId: string
  userId: string
  nickname: string
  initialTeam: MyTeam | null
}) {
  const [connected, setConnected] = useState(false)
  const [team, setTeam] = useState<MyTeam | null>(initialTeam)
  const [ended, setEnded] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    let cancelled = false

    const refreshTeam = async () => {
      const { data } = await supabase.rpc("my_team")
      if (!cancelled) setTeam(toMyTeam(data))
    }

    const channel = supabase.channel(classChannelName(sessionId), {
      config: { private: true, presence: { key: userId } },
    })

    const start = async () => {
      await supabase.realtime.setAuth()
      if (cancelled) return

      channel
        .on("broadcast", { event: TEAM_CHANGED_EVENT }, () => {
          void refreshTeam()
        })
        .on("broadcast", { event: CLASS_ENDED_EVENT }, () => {
          setEnded(true)
        })
        .subscribe(async (status) => {
          setConnected(status === "SUBSCRIBED")
          if (status === "SUBSCRIBED") {
            await channel.track({ nickname })
            // 연결이 끊긴 사이에 놓친 신호가 있을 수 있어서 연결될 때마다 한 번 더 불러온다.
            await refreshTeam()
          }
        })
    }
    void start()

    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [sessionId, userId, nickname])

  if (ended) {
    return (
      <div className="flex w-full max-w-sm flex-col items-center gap-2 text-center">
        <p className="font-heading text-xl font-semibold">수업이 끝났어요</p>
        <p className="text-muted-foreground">
          다음 수업에는 선생님께 새 QR을 받아서 들어오세요.
        </p>
      </div>
    )
  }

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6">
      <TeamPanel team={team} nickname={nickname} />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {connected ? "선생님과 연결됐어요." : "연결하는 중..."}
      </p>
    </div>
  )
}

function TeamPanel({ team, nickname }: { team: MyTeam | null; nickname: string }) {
  if (!team || team.stage === "joining") {
    return <p className="text-muted-foreground">수업이 곧 시작돼요.</p>
  }
  if (team.stage === "building") {
    return <p className="text-muted-foreground">선생님이 팀을 만들고 있어요.</p>
  }
  if (team.stage === "unassigned") {
    return (
      <p className="text-muted-foreground">
        아직 팀이 없어요. 선생님을 기다려 주세요.
      </p>
    )
  }

  const isAll = team.mode === "all"
  return (
    <section
      aria-label={isAll ? "전체 활동" : `${team.teamNumber}팀`}
      className="flex w-full flex-col items-center gap-4 rounded-lg border p-6"
    >
      <h2 data-testid="team-title" className="font-heading text-3xl font-semibold">
        {isAll ? "전체 활동" : `${team.teamNumber}팀`}
      </h2>
      <p data-testid="team-total" className="text-muted-foreground">
        {isAll ? "전체" : "팀원"} {team.total}명
      </p>
      <ul data-testid="team-members" className="flex flex-wrap justify-center gap-2">
        {team.members.map((name) => (
          <li
            key={name}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm",
              name === nickname && "border-primary bg-primary/10 font-medium"
            )}
          >
            {name}
            {name === nickname && " (나)"}
          </li>
        ))}
      </ul>
    </section>
  )
}
