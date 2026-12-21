"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

import { ManualAddStudents } from "@/components/manual-add-students"
import { ScoreRanking } from "@/components/score-ranking"
import { TimeBar } from "@/components/time-bar"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  PLAY_MODES,
  playErrorMessage,
  type PlayMode,
  type ScoreRow,
  type TeacherPlay,
  type TeamScore,
} from "@/lib/chosung"
import { isPresent } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"
import { useClassChannel } from "@/lib/use-class-channel"
import { cn } from "@/lib/utils"

type State = { run: TeacherPlay | null; scores: ScoreRow[]; teams: TeamScore[] }
type WordSet = { id: string; title: string; words: string[] }

export function ChosungRunner({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<State | null>(null)
  const [sets, setSets] = useState<WordSet[]>([])
  const [setId, setSetId] = useState("")
  const [mode, setMode] = useState<PlayMode>("talk")
  // 진행 중이거나 끝난 놀이가 있어도 새 놀이를 고를 수 있다.
  const [choosing, setChoosing] = useState(false)
  const [confirmingStart, setConfirmingStart] = useState(false)
  const [showScores, setShowScores] = useState(false)
  const [confirmingFinish, setConfirmingFinish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const { data, error } = await createClient().rpc("chosung_teacher_state", {
      p_session_id: sessionId,
    })
    if (error) setError(playErrorMessage(error.message))
    else setState(data as State)
  }, [sessionId])

  const { participants, onlineIds, connected, reload, notifyActivityChanged } =
    useClassChannel(sessionId, { onSubmissionChanged: refresh })

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const supabase = createClient()
      const [stateResult, setsResult] = await Promise.all([
        supabase.rpc("chosung_teacher_state", { p_session_id: sessionId }),
        supabase
          .from("chosung_sets")
          .select("id, title, words")
          .order("created_at", { ascending: false }),
      ])
      if (cancelled) return
      if (stateResult.error) setError(playErrorMessage(stateResult.error.message))
      else setState(stateResult.data as State)
      setSets(setsResult.data ?? [])
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [sessionId])

  if (!state) {
    return <p className="text-sm text-muted-foreground">{error ?? "불러오는 중..."}</p>
  }

  const { run } = state
  const scoreOf = new Map(state.scores.map((s) => [s.participantId, s.score]))
  const onlineCount = participants.filter((p) => !p.added_by_teacher && isPresent(p, onlineIds)).length
  const players = participants
    .filter((p) => isPresent(p, onlineIds) || scoreOf.has(p.id))
    .map((p) => ({ ...p, score: scoreOf.get(p.id) ?? 0 }))
  const rankingRows = players.map((p) => ({ name: p.nickname, score: p.score }))
  const chosenMode: PlayMode = onlineCount === 0 ? "talk" : mode
  const chosenSet = sets.find((s) => s.id === setId) ?? sets[0]
  const showSetup = !run || choosing

  const call = async (name: string, args: Record<string, unknown>) => {
    setBusy(true)
    setError(null)
    const { error } = await createClient().rpc(name, args)
    if (error) setError(playErrorMessage(error.message))
    else await notifyActivityChanged()
    await refresh()
    setBusy(false)
    return !error
  }

  const start = async (confirmed: boolean) => {
    if (!chosenSet) return
    if (!confirmed) {
      const { data } = await createClient()
        .from("activity_runs")
        .select("id")
        .eq("session_id", sessionId)
        .maybeSingle()
      if (data) return setConfirmingStart(true)
    }
    setConfirmingStart(false)
    const ok = await call("start_chosung_run", {
      p_session_id: sessionId,
      p_set_id: chosenSet.id,
      p_mode: chosenMode,
    })
    if (ok) {
      setChoosing(false)
      setShowScores(false)
      setConfirmingFinish(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {showSetup ? (
        <section aria-label="놀이 준비" className="flex flex-col gap-4 rounded-lg border p-4">
          {sets.length === 0 ? (
            <p className="text-sm text-muted-foreground">먼저 단어 세트를 만들어 주세요.</p>
          ) : (
            <label className="grid max-w-sm gap-2 text-sm font-medium">
              단어 세트
              <select
                className="h-11 rounded-md border bg-background px-2 font-normal"
                value={chosenSet?.id ?? ""}
                onChange={(e) => setSetId(e.target.value)}
              >
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.words.length}개)
                  </option>
                ))}
              </select>
            </label>
          )}

          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">진행 방식</legend>
            {PLAY_MODES.map((m) => {
              const disabled = m.id !== "talk" && onlineCount === 0
              return (
                <label
                  key={m.id}
                  className={cn("flex min-h-11 items-center gap-3 text-sm", disabled && "opacity-50")}
                >
                  <input
                    type="radio"
                    name="play-mode"
                    checked={chosenMode === m.id}
                    disabled={disabled}
                    onChange={() => setMode(m.id)}
                  />
                  <span>
                    <span className="font-medium">{m.label}</span>
                    <span className="block text-muted-foreground">{m.description}</span>
                  </span>
                </label>
              )
            })}
          </fieldset>

          {confirmingStart ? (
            <div role="alertdialog" aria-label="시작 확인" className="flex flex-col gap-2">
              <p className="text-sm">
                진행 중인 쓰기 활동과 학생들의 답이 지워져요. 놀이를 시작할까요?
              </p>
              <div className="flex gap-2">
                <Button className="min-h-11" onClick={() => void start(true)} disabled={busy}>
                  지우고 시작
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setConfirmingStart(false)}
                >
                  취소
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-11"
                onClick={() => void start(false)}
                disabled={busy || !chosenSet || !connected || participants.length === 0}
              >
                놀이 시작
              </Button>
              {run && (
                <Button variant="outline" className="min-h-11" onClick={() => setChoosing(false)}>
                  돌아가기
                </Button>
              )}
              <Link
                href="/admin/activities/play/chosung/sets"
                className={buttonVariants({ variant: "outline", className: "min-h-11" })}
              >
                단어 세트 관리
              </Link>
            </div>
          )}
          {participants.length === 0 && (
            <p className="text-sm text-muted-foreground">
              학생이 들어오거나 직접 추가해야 시작할 수 있어요.
            </p>
          )}
        </section>
      ) : (
        <section
          aria-label="문제"
          className="flex flex-col items-center gap-4 rounded-lg border p-6 text-center"
        >
          {run.phase === "waiting" && <p>준비됐어요. 첫 문제를 내 주세요.</p>}
          {run.phase === "finished" && <ScoreRanking title="최종 점수" rows={rankingRows} />}
          {(run.phase === "open" || run.phase === "buzzed" || run.phase === "revealed") && (
            <>
              <p className="text-sm text-muted-foreground">
                {run.position} / {run.total}
              </p>
              <p data-testid="chosung" className="text-6xl font-bold tracking-widest break-all">
                {run.chosung}
              </p>
              {(run.phase === "open" || run.phase === "buzzed") && run.remainingMs !== null && (
                <TimeBar
                  key={`${run.runId}-${run.position}-${run.remainingMs}`}
                  remainingMs={run.remainingMs}
                  paused={run.phase === "buzzed"}
                />
              )}
              {run.phase === "revealed" && (
                <>
                  <p data-testid="answer" className="text-2xl font-semibold">
                    {run.answers?.join(", ")}
                  </p>
                  <p>{run.winnerName ? `${run.winnerName} +${run.points}점` : "맞힌 사람이 없어요."}</p>
                </>
              )}
              {run.phase === "open" && run.mode === "talk" && (
                <p className="text-sm text-muted-foreground">
                  점수판에서 맞힌 학생의 맞힘을 눌러 주세요.
                </p>
              )}
              {run.phase === "buzzed" && (
                <div className="flex flex-col items-center gap-2">
                  <p className="text-xl font-semibold">{run.buzzerName} 학생이 먼저 눌렀어요</p>
                  <div className="flex gap-2">
                    <Button
                      className="min-h-11"
                      disabled={busy}
                      onClick={() =>
                        void call("chosung_judge", { p_run_id: run.runId, p_correct: true })
                      }
                    >
                      정답
                    </Button>
                    <Button
                      variant="outline"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() =>
                        void call("chosung_judge", { p_run_id: run.runId, p_correct: false })
                      }
                    >
                      오답
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap justify-center gap-2">
            {(run.phase === "open" || run.phase === "buzzed") && (
              <Button
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => void call("chosung_reveal", { p_run_id: run.runId })}
              >
                정답 공개
              </Button>
            )}
            {(run.phase === "waiting" || run.phase === "revealed") && (
              <Button
                className="min-h-11"
                disabled={busy}
                onClick={() => void call("chosung_next", { p_run_id: run.runId })}
              >
                {run.position >= run.total ? "순위 보기" : "다음 문제"}
              </Button>
            )}
            {run.phase !== "finished" && (
              <>
                <Button
                  variant="outline"
                  className="min-h-11"
                  aria-pressed={showScores}
                  onClick={() => setShowScores(!showScores)}
                >
                  {showScores ? "점수 닫기" : "점수 보기"}
                </Button>
                <Button
                  variant="destructive"
                  className="min-h-11"
                  disabled={busy || confirmingFinish}
                  onClick={() => setConfirmingFinish(true)}
                >
                  놀이 종료
                </Button>
              </>
            )}
            <Button variant="outline" className="min-h-11" onClick={() => setChoosing(true)}>
              새 놀이
            </Button>
          </div>

          {confirmingFinish && run.phase !== "finished" && (
            <div role="alertdialog" aria-label="놀이 종료 확인" className="flex flex-col gap-2">
              <p className="text-sm">놀이를 끝내고 최종 점수를 보여 줄까요?</p>
              <div className="flex justify-center gap-2">
                <Button
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => {
                    setConfirmingFinish(false)
                    void call("chosung_finish", { p_run_id: run.runId })
                  }}
                >
                  끝내기
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setConfirmingFinish(false)}
                >
                  취소
                </Button>
              </div>
            </div>
          )}

          {showScores && run.phase !== "finished" && (
            <ScoreRanking title="현재 점수" rows={rankingRows} />
          )}
        </section>
      )}

      <section aria-label="점수판" className="flex flex-col gap-3">
        <h2 className="font-heading text-base font-medium">점수판</h2>
        {state.teams.length > 0 && (
          <p className="text-sm">
            {state.teams.map((t) => `${t.number}팀 ${t.score}점`).join(" · ")}
          </p>
        )}
        {players.length === 0 ? (
          <p className="text-sm text-muted-foreground">아직 학생이 없어요.</p>
        ) : (
          <ul className="flex max-w-sm flex-col divide-y">
            {players.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1">
                <span className="flex-1 truncate text-sm">{p.nickname}</span>
                <span className="text-sm tabular-nums">{p.score}점</span>
                {run?.mode === "talk" && run.phase === "open" && !showSetup && (
                  <Button
                    className="min-h-11"
                    aria-label={`${p.nickname} 맞힘`}
                    disabled={busy}
                    onClick={() =>
                      void call("chosung_award", { p_run_id: run.runId, p_participant_id: p.id })
                    }
                  >
                    맞힘
                  </Button>
                )}
                {([-1, 1] as const).map((delta) => (
                  <Button
                    key={delta}
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label={`${p.nickname} ${delta > 0 ? "+1" : "-1"}`}
                    disabled={busy || (delta < 0 && p.score === 0)}
                    onClick={() =>
                      void call("add_play_score", { p_participant_id: p.id, p_delta: delta })
                    }
                  >
                    {delta > 0 ? "+1" : "-1"}
                  </Button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="rounded-lg border">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 font-medium">
          학생 직접 추가
        </summary>
        <div className="p-2">
          <ManualAddStudents sessionId={sessionId} onChanged={reload} />
        </div>
      </details>
    </div>
  )
}
