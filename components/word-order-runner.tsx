"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { WordOrderPrompt } from "@/components/word-order-prompt"
import { isPresent } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"
import { useClassChannel } from "@/lib/use-class-channel"
import { runErrorMessage, type ActivityQuestion } from "@/lib/word-order"
import { cn } from "@/lib/utils"

export type SetOption = { id: string; title: string; questionCount: number }

export type RunInfo = {
  id: string
  status: "collecting" | "revealed"
  questions: ActivityQuestion[]
}

type RunRow = {
  id: string
  status: RunInfo["status"]
  activity_questions: ActivityQuestion[]
}

const toRunInfo = (row: RunRow | null): RunInfo | null =>
  row
    ? {
        id: row.id,
        status: row.status,
        questions: [...row.activity_questions].sort((a, b) => a.position - b.position),
      }
    : null

type ResultRow = {
  out_question_id: string
  out_participant_id: string
  out_answer_text: string
}

const SETS_HREF = "/admin/activities/writing/word-order/sets"

// 제출한 학생의 참가자 id. 실패하면 null이다.
const fetchSubmittedIds = async (runId: string): Promise<Set<string> | null> => {
  const supabase = createClient()
  const { data } = await supabase.rpc("run_progress", { p_run_id: runId })
  if (!data) return null
  return new Set((data as { out_participant_id: string }[]).map((r) => r.out_participant_id))
}

export function WordOrderRunner({
  sessionId,
  sets,
  initialRun,
}: {
  sessionId: string
  sets: SetOption[]
  initialRun: RunInfo | null
}) {
  const [run, setRun] = useState<RunInfo | null>(initialRun)
  const [submittedIds, setSubmittedIds] = useState<Set<string>>(new Set())
  const [results, setResults] = useState<ResultRow[]>([])
  const [selectedSet, setSelectedSet] = useState(sets[0]?.id ?? "")
  const [confirmingStart, setConfirmingStart] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const runId = run?.id ?? null
  const runStatus = run?.status ?? null

  const loadProgress = useCallback(async () => {
    if (!runId) return
    const ids = await fetchSubmittedIds(runId)
    if (ids) setSubmittedIds(ids)
  }, [runId])

  const { participants, onlineIds, connected, notifyActivityChanged } = useClassChannel(
    sessionId,
    { onSubmissionChanged: () => void loadProgress() }
  )

  const loadRun = useCallback(async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from("activity_runs")
      .select("id, status, activity_questions(id, position, words, grammar)")
      .eq("session_id", sessionId)
      .maybeSingle<RunRow>()
    setRun(toRunInfo(data))
  }, [sessionId])

  // 제출 받는 중에는 신호를 놓칠 때를 대비해 몇 초마다 한 번 더 확인한다.
  useEffect(() => {
    if (!runId) return
    let cancelled = false
    const tick = () =>
      void fetchSubmittedIds(runId).then((ids) => {
        if (!cancelled && ids) setSubmittedIds(ids)
      })
    tick()
    if (runStatus !== "collecting") {
      return () => {
        cancelled = true
      }
    }
    const timer = setInterval(tick, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [runId, runStatus])

  useEffect(() => {
    if (!runId || runStatus !== "revealed") return
    let cancelled = false
    const supabase = createClient()
    void supabase.rpc("run_results", { p_run_id: runId }).then(({ data }) => {
      if (!cancelled && data) setResults(data as ResultRow[])
    })
    return () => {
      cancelled = true
    }
  }, [runId, runStatus])

  // 제출 대상은 기기가 있는 학생(직접 추가한 학생 제외)이다. 접속해 있거나 이미 제출한 학생을 센다.
  const students = participants.filter((p) => p.user_id !== null)
  const onlineStudents = students.filter((p) => isPresent(p, onlineIds))
  const chips = students.filter((p) => isPresent(p, onlineIds) || submittedIds.has(p.id))
  const submittedCount = chips.filter((p) => submittedIds.has(p.id)).length
  const allSubmitted = chips.length > 0 && submittedCount === chips.length

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(runErrorMessage(e instanceof Error ? e.message : ""))
    } finally {
      setBusy(false)
    }
  }

  const start = () =>
    act(async () => {
      const supabase = createClient()
      const { error: rpcError } = await supabase.rpc("start_word_order_run", {
        p_session_id: sessionId,
        p_set_id: selectedSet,
      })
      if (rpcError) throw new Error(rpcError.message)
      setConfirmingStart(false)
      setResults([])
      setSubmittedIds(new Set())
      await loadRun()
      await notifyActivityChanged()
    })

  const reveal = () =>
    act(async () => {
      if (!runId) return
      const supabase = createClient()
      const { error: rpcError } = await supabase.rpc("reveal_run", { p_run_id: runId })
      if (rpcError) throw new Error(rpcError.message)
      await loadProgress()
      await loadRun()
      await notifyActivityChanged()
    })

  const startControls = (
    <section
      aria-label="활동 시작"
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 className="font-heading text-base font-medium">
        {run ? "새 활동 시작" : "활동 시작"}
      </h2>
      {sets.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          먼저 문제 세트를 만들어 주세요.
        </p>
      ) : (
        <>
          <div className="grid gap-1">
            <label htmlFor="set-select" className="text-sm font-medium">
              문제 세트
            </label>
            <select
              id="set-select"
              value={selectedSet}
              onChange={(e) => setSelectedSet(e.target.value)}
              className="h-11 max-w-md rounded-md border bg-background px-3 text-sm"
            >
              {sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.title} ({set.questionCount}문제)
                </option>
              ))}
            </select>
          </div>

          {confirmingStart ? (
            <div role="alertdialog" aria-label="새 활동 시작 확인" className="flex flex-col gap-3">
              <p className="text-sm">
                새로 시작하면 지금 활동의 문제와 학생들의 답이 모두 지워져요. 시작할까요?
              </p>
              <div className="flex gap-2">
                <Button className="min-h-11" onClick={() => void start()} disabled={busy}>
                  지우고 새로 시작
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setConfirmingStart(false)}
                  disabled={busy}
                >
                  취소
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Button
                className="min-h-11 w-fit"
                onClick={() => (run ? setConfirmingStart(true) : void start())}
                disabled={busy || !selectedSet || onlineStudents.length === 0}
              >
                활동 시작
              </Button>
              {onlineStudents.length === 0 && (
                <p className="text-sm text-muted-foreground">접속한 학생이 있어야 시작할 수 있어요.</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={SETS_HREF}
          className={buttonVariants({ variant: "outline", className: "min-h-11" })}
        >
          문제 세트 관리
        </Link>
        {!connected && <span className="text-sm text-muted-foreground">연결하는 중...</span>}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {run?.status === "collecting" && (
        <section aria-label="제출 현황" className="flex flex-col gap-4 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-lg font-medium">
              제출{" "}
              <span data-testid="submitted-count" className="tabular-nums">
                {submittedCount}
              </span>{" "}
              / <span className="tabular-nums">{chips.length}</span>명
            </h2>
            <Button
              variant={allSubmitted ? "default" : "outline"}
              className="min-h-11"
              onClick={() => void reveal()}
              disabled={busy}
            >
              결과 보기
            </Button>
          </div>
          {allSubmitted && (
            <p data-testid="all-submitted" className="text-sm font-medium">
              모두 제출했어요. 결과를 열면 학생들이 더 고칠 수 없어요.
            </p>
          )}
          {chips.length === 0 ? (
            <p className="text-sm text-muted-foreground">접속한 학생이 아직 없어요.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {chips.map((p) => {
                const done = submittedIds.has(p.id)
                return (
                  <li
                    key={p.id}
                    data-submitted={done}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-sm",
                      done ? "bg-muted font-medium" : "text-muted-foreground"
                    )}
                  >
                    {done ? "✓ " : ""}
                    {p.nickname}
                  </li>
                )
              })}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            제출한 답의 내용은 결과를 열 때까지 보이지 않아요. 직접 추가한 학생은 기기가 없어서 세지 않아요.
          </p>
        </section>
      )}

      {run?.status === "revealed" && (
        <Results
          run={run}
          results={results}
          students={students}
          submittedIds={submittedIds}
        />
      )}

      {startControls}
    </div>
  )
}

function Results({
  run,
  results,
  students,
  submittedIds,
}: {
  run: RunInfo
  results: ResultRow[]
  students: { id: string; nickname: string }[]
  submittedIds: Set<string>
}) {
  const nameOf = new Map(students.map((s) => [s.id, s.nickname]))
  const order = new Map(students.map((s, i) => [s.id, i]))
  const notSubmitted = students.filter((s) => !submittedIds.has(s.id))

  return (
    <section aria-label="결과" className="flex flex-col gap-4">
      <h2 className="font-heading text-lg font-medium">결과</h2>

      {run.questions.map((question, index) => {
        const answers = results
          .filter((r) => r.out_question_id === question.id)
          .sort(
            (a, b) =>
              (order.get(a.out_participant_id) ?? 0) - (order.get(b.out_participant_id) ?? 0)
          )
        return (
          <details
            key={question.id}
            open
            className="rounded-lg border"
            data-testid="result-question"
          >
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 font-medium">
              {index + 1}번
              <span className="text-sm font-normal text-muted-foreground">
                답 {answers.length}개
              </span>
            </summary>
            <div className="flex flex-col gap-4 p-4 pt-0">
              <WordOrderPrompt words={question.words} grammar={question.grammar} />
              <ul className="flex flex-col gap-2">
                {answers.map((answer) => (
                  <li
                    key={answer.out_participant_id}
                    className="rounded-md bg-muted px-3 py-2 text-sm"
                  >
                    <span className="mr-2 font-medium">
                      {nameOf.get(answer.out_participant_id) ?? "?"}
                    </span>
                    {answer.out_answer_text === "" ? (
                      <span className="text-muted-foreground">(쓰지 않았어요)</span>
                    ) : (
                      <span className="break-words">{answer.out_answer_text}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )
      })}

      {notSubmitted.length > 0 && (
        <p data-testid="not-submitted" className="text-sm text-muted-foreground">
          제출하지 않은 학생: {notSubmitted.map((s) => s.nickname).join(", ")}
        </p>
      )}
    </section>
  )
}
