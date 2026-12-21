"use client"

import { useState } from "react"

import { ScoreRanking } from "@/components/score-ranking"
import { TimeBar } from "@/components/time-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { MyPlay } from "@/lib/chosung"

// 학생의 초성 놀이 화면. 정답 판정과 순서는 서버가 정한다.
export function ChosungStudent({
  play,
  nickname,
  onAnswer,
  onBuzz,
}: {
  play: MyPlay
  nickname: string
  // correct, wrong, too_soon, timeout, closed 중 하나를 돌려준다.
  onAnswer: (text: string) => Promise<string>
  onBuzz: () => Promise<void>
}) {
  if (play.phase === "waiting") {
    return <p className="text-muted-foreground">곧 첫 문제가 나와요.</p>
  }
  if (play.phase === "finished") {
    return <ScoreRanking title="최종 점수" rows={play.ranking ?? []} highlight={nickname} />
  }

  return (
    <section
      aria-label="초성 놀이"
      className="flex w-full flex-col items-center gap-4 rounded-lg border p-6 text-center"
    >
      <p className="text-sm text-muted-foreground">
        {play.position} / {play.total}
      </p>
      <p data-testid="chosung" className="text-5xl font-bold tracking-widest break-all">
        {play.chosung}
      </p>
      {(play.phase === "open" || play.phase === "buzzed") && play.remainingMs !== null && (
        <TimeBar
          key={`${play.runId}-${play.position}-${play.remainingMs}`}
          remainingMs={play.remainingMs}
          paused={play.phase === "buzzed"}
        />
      )}

      {play.phase === "revealed" && (
        <>
          <p data-testid="answer" className="text-2xl font-semibold">
            {play.answers?.join(", ")}
          </p>
          <p>
            {play.isWinner
              ? `맞혔어요! +${play.points}점`
              : play.winnerName
                ? `${play.winnerName} 학생이 맞혔어요.`
                : "맞힌 사람이 없어요."}
          </p>
        </>
      )}
      {play.phase === "buzzed" && (
        <p className="text-lg font-semibold">
          {play.isBuzzer ? "내 차례예요. 말해 보세요!" : `${play.buzzerName} 학생이 먼저 눌렀어요.`}
        </p>
      )}
      {play.phase === "open" &&
        (play.mode === "talk" ? (
          <p>말로 대답해 보세요.</p>
        ) : play.mode === "type" ? (
          // 문제가 바뀌면 쓴 글과 안내를 지운다.
          <AnswerForm key={`${play.runId}-${play.position}`} onAnswer={onAnswer} />
        ) : play.excluded ? (
          <p className="text-muted-foreground">이번 문제는 쉬고 다음 문제를 기다려요.</p>
        ) : (
          <Button className="h-24 w-full text-2xl" onClick={() => void onBuzz()}>
            저요!
          </Button>
        ))}
    </section>
  )
}

function AnswerForm({ onAnswer }: { onAnswer: (text: string) => Promise<string> }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    const result = await onAnswer(text)
    setBusy(false)
    if (result === "wrong") setMessage("틀렸어요. 3초 뒤에 다시 해 보세요.")
    else if (result === "timeout") setMessage("시간이 끝났어요.")
    else if (result === "too_soon") setMessage("조금만 기다렸다가 다시 해 보세요.")
    else if (result === "error") setMessage("잘 안 됐어요. 다시 해 주세요.")
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <Input
        aria-label="정답"
        className="h-11 text-center"
        autoComplete="off"
        maxLength={30}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button type="submit" className="min-h-11" disabled={busy}>
        맞히기
      </Button>
      {message && <p role="status">{message}</p>}
    </form>
  )
}
