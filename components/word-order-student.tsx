"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import { WordOrderPrompt } from "@/components/word-order-prompt"
import {
  blankCount,
  buildAnswers,
  LIMITS,
  type MyActivity,
} from "@/lib/word-order"

const noopSubscribe = () => () => {}

// 쓰는 중인 답은 브라우저에 저장해서, 화면이 꺼져도 이어서 쓸 수 있다.
const draftKey = (runId: string) => `word-order-draft:${runId}`

const loadDraft = (runId: string): Record<string, string> | null => {
  try {
    const raw = window.localStorage.getItem(draftKey(runId))
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null
    const entries = Object.entries(parsed as Record<string, unknown>)
    return entries.every(([, value]) => typeof value === "string")
      ? (Object.fromEntries(entries) as Record<string, string>)
      : null
  } catch {
    return null
  }
}

// 학생의 문제 화면. localStorage는 브라우저에만 있으므로 마운트된 뒤에 그린다.
export function WordOrderStudent(props: {
  activity: MyActivity
  // 제출과 취소는 상위에서 서버에 보내고, 실패하면 보여 줄 문구를 돌려준다.
  onSubmit: (answers: Record<string, string>) => Promise<string | null>
  onCancel: () => Promise<string | null>
}) {
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
  if (!mounted) return <p className="text-sm text-muted-foreground">불러오는 중...</p>
  return <Form key={props.activity.runId} {...props} />
}

function Form({
  activity,
  onSubmit,
  onCancel,
}: {
  activity: MyActivity
  onSubmit: (answers: Record<string, string>) => Promise<string | null>
  onCancel: () => Promise<string | null>
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(
    () => (activity.submitted ? activity.answers : loadDraft(activity.runId) ?? activity.answers)
  )
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    window.localStorage.setItem(draftKey(activity.runId), JSON.stringify(answers))
  }, [answers, activity.runId])

  const revealed = activity.status === "revealed"
  const editable = !revealed && !activity.submitted

  const send = async () => {
    setBusy(true)
    setError(null)
    const message = await onSubmit(buildAnswers(activity.questions, answers))
    setBusy(false)
    setConfirming(false)
    if (message) setError(message)
  }

  const handleSubmit = () => {
    const blanks = blankCount(buildAnswers(activity.questions, answers))
    if (blanks > 0 && !confirming) {
      setConfirming(true)
      return
    }
    void send()
  }

  const cancel = async () => {
    setBusy(true)
    setError(null)
    const message = await onCancel()
    setBusy(false)
    if (message) setError(message)
  }

  const blanks = blankCount(buildAnswers(activity.questions, answers))

  return (
    <section aria-label="단어 순서에 맞춰 문장 쓰기" className="flex w-full flex-col gap-5 text-left">
      <header className="flex flex-col gap-1">
        <h2 className="font-heading text-xl font-semibold">단어 순서에 맞춰 문장 쓰기</h2>
        <p className="text-sm text-muted-foreground">
          단어를 순서대로 써서 한 문장을 만드세요. 파란 표시의 문법은 꼭 쓰세요.
        </p>
      </header>

      {revealed && (
        <p data-testid="activity-status" className="rounded-md bg-muted px-3 py-2 text-sm font-medium">
          {activity.submitted ? "제출했어요." : "제출하지 못했어요."} 선생님이 결과를 열었어요.
        </p>
      )}
      {!revealed && activity.submitted && (
        <p data-testid="activity-status" className="rounded-md bg-muted px-3 py-2 text-sm font-medium">
          제출했어요. 선생님을 기다려 주세요.
        </p>
      )}

      <ol className="flex flex-col gap-5">
        {activity.questions.map((question, index) => (
          <li key={question.id} className="flex flex-col gap-2 rounded-lg border p-4">
            <p className="font-medium">{index + 1}번</p>
            <WordOrderPrompt words={question.words} grammar={question.grammar} />
            {editable ? (
              <textarea
                aria-label={`${index + 1}번 답`}
                rows={2}
                maxLength={LIMITS.answerMax}
                value={answers[question.id] ?? ""}
                onChange={(e) => setAnswers((current) => ({ ...current, [question.id]: e.target.value }))}
                className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-base"
              />
            ) : (
              <p
                aria-label={`${index + 1}번 낸 답`}
                className="min-h-11 rounded-md bg-muted px-3 py-2 text-base break-words whitespace-pre-wrap"
              >
                {(answers[question.id] ?? "") || <span className="text-muted-foreground">(쓰지 않았어요)</span>}
              </p>
            )}
          </li>
        ))}
      </ol>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {editable &&
        (confirming ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">쓰지 않은 문제가 {blanks}개 있어요. 그대로 낼까요?</p>
            <div className="flex gap-2">
              <Button className="min-h-11" onClick={() => void send()} disabled={busy}>
                그대로 내기
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => setConfirming(false)} disabled={busy}>
                더 쓰기
              </Button>
            </div>
          </div>
        ) : (
          <Button className="min-h-12 w-full text-base" onClick={handleSubmit} disabled={busy}>
            {busy ? "내는 중..." : "제출"}
          </Button>
        ))}

      {!revealed && activity.submitted && (
        <Button variant="outline" className="min-h-12 w-full text-base" onClick={() => void cancel()} disabled={busy}>
          제출 취소
        </Button>
      )}
    </section>
  )
}
