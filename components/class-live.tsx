"use client"

import type { RealtimeChannel } from "@supabase/supabase-js"
import { useCallback, useEffect, useRef, useState } from "react"

import { ChosungStudent } from "@/components/chosung-student"
import { WordOrderStudent } from "@/components/word-order-student"
import type { MyPlay } from "@/lib/chosung"
import {
  ACTIVITY_CHANGED_EVENT,
  CLASS_ENDED_EVENT,
  classChannelName,
  SUBMISSION_CHANGED_EVENT,
  TEAM_CHANGED_EVENT,
  toMyTeam,
  type MyTeam,
} from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"
import { submitErrorMessage, toMyActivity, type MyActivity } from "@/lib/word-order"

// 학생의 수업 화면. 한 채널로 세 가지를 한다.
// 1) 접속해 있다고 강사 화면에 알린다(Presence). 탭을 닫거나 연결이 끊기면 저절로 빠진다.
// 2) 강사가 팀을 완료하면 신호를 받아 자기 팀을 다시 불러온다(Broadcast).
// 3) 강사가 활동을 시작하거나 결과를 열면 신호를 받아 활동을 다시 불러온다. 제출하면 강사에게 알린다.
export function ClassLive({
  sessionId,
  userId,
  nickname,
  initialTeam,
  initialActivity,
  initialPlay,
}: {
  sessionId: string
  userId: string
  nickname: string
  initialTeam: MyTeam | null
  initialActivity: MyActivity | null
  initialPlay: MyPlay | null
}) {
  const [connected, setConnected] = useState(false)
  const [team, setTeam] = useState<MyTeam | null>(initialTeam)
  const [activity, setActivity] = useState<MyActivity | null>(initialActivity)
  const [play, setPlay] = useState<MyPlay | null>(initialPlay)
  const [ended, setEnded] = useState(false)
  const channelRef = useRef<RealtimeChannel | null>(null)

  const refreshActivity = useCallback(async () => {
    const supabase = createClient()
    // 쓰기 활동과 놀이는 한 수업에 하나만 있어서 함께 불러온다.
    const [writing, game] = await Promise.all([
      supabase.rpc("my_activity"),
      supabase.rpc("my_play"),
    ])
    setActivity(toMyActivity(writing.data))
    setPlay(game.data as MyPlay | null)
  }, [])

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
    channelRef.current = channel

    const start = async () => {
      await supabase.realtime.setAuth()
      if (cancelled) return

      channel
        .on("broadcast", { event: TEAM_CHANGED_EVENT }, () => {
          void refreshTeam()
        })
        .on("broadcast", { event: ACTIVITY_CHANGED_EVENT }, () => {
          void refreshActivity()
        })
        .on("broadcast", { event: CLASS_ENDED_EVENT }, () => {
          setEnded(true)
        })
        .subscribe(async (status) => {
          setConnected(status === "SUBSCRIBED")
          if (status === "SUBSCRIBED") {
            await channel.track({ nickname })
            // 연결이 끊긴 사이에 놓친 신호가 있을 수 있어서 연결될 때마다 한 번 더 불러온다.
            await Promise.all([refreshTeam(), refreshActivity()])
          }
        })
    }
    void start()

    return () => {
      cancelled = true
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [sessionId, userId, nickname, refreshActivity])

  const notifySubmission = async () => {
    await channelRef.current?.send({
      type: "broadcast",
      event: SUBMISSION_CHANGED_EVENT,
      payload: {},
    })
  }

  // 제출하거나 취소한 뒤 강사에게 알리고 내 상태를 다시 불러온다. 실패하면 보여 줄 문구를 돌려준다.
  const submit = async (answers: Record<string, string>) => {
    if (!activity) return null
    const supabase = createClient()
    const { error } = await supabase.rpc("submit_answers", {
      p_run_id: activity.runId,
      p_answers: answers,
    })
    if (error) {
      await refreshActivity()
      return submitErrorMessage(error.message)
    }
    await notifySubmission()
    await refreshActivity()
    return null
  }

  const cancelSubmission = async () => {
    if (!activity) return null
    const supabase = createClient()
    const { error } = await supabase.rpc("cancel_submission", { p_run_id: activity.runId })
    if (error) {
      await refreshActivity()
      return submitErrorMessage(error.message)
    }
    await notifySubmission()
    await refreshActivity()
    return null
  }

  // 먼저 도착한 학생이 득점하거나 버튼을 잡으면 강사와 다른 학생 화면도 다시 불러와야 한다.
  const notifyPlay = async () => {
    await notifySubmission()
    await channelRef.current?.send({
      type: "broadcast",
      event: ACTIVITY_CHANGED_EVENT,
      payload: {},
    })
    await refreshActivity()
  }

  const answer = async (text: string) => {
    if (!play) return "closed"
    const { data, error } = await createClient().rpc("chosung_answer", {
      p_run_id: play.runId,
      p_position: play.position,
      p_text: text,
    })
    if (error) return "error"
    if (data === "correct") await notifyPlay()
    else if (data === "closed") await refreshActivity()
    return data as string
  }

  const buzz = async () => {
    if (!play) return
    await createClient().rpc("chosung_buzz", { p_run_id: play.runId, p_position: play.position })
    await notifyPlay()
  }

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
    <div
      className={cn(
        "flex w-full flex-col items-center gap-6",
        activity ? "max-w-xl" : "max-w-sm"
      )}
    >
      {activity && (
        <WordOrderStudent activity={activity} onSubmit={submit} onCancel={cancelSubmission} />
      )}
      {play && <ChosungStudent play={play} nickname={nickname} onAnswer={answer} onBuzz={buzz} />}
      {/* 문제를 풀거나 놀이를 할 때는 집중하도록 팀 안내를 숨긴다. */}
      {!play && (!activity || activity.status === "revealed") && (
        <TeamPanel team={team} nickname={nickname} />
      )}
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
