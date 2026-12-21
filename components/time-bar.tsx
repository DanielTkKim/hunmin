"use client"

import { useEffect, useState } from "react"

import { pointsFor, TIME_LIMIT_MS } from "@/lib/chosung"

const TICK_MS = 100

// 문제의 남은 시간을 줄어드는 막대로 보여 준다. 서버가 준 남은 시간에서 이어서 센다.
// 서버 값이 새로 오면 처음부터 다시 세도록 부르는 쪽에서 key를 바꾼다.
export function TimeBar({ remainingMs, paused }: { remainingMs: number; paused?: boolean }) {
  const [left, setLeft] = useState(remainingMs)

  useEffect(() => {
    if (paused) return
    const startedAt = performance.now()
    const timer = window.setInterval(() => {
      const next = Math.max(0, remainingMs - (performance.now() - startedAt))
      setLeft(next)
      if (next === 0) window.clearInterval(timer)
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [remainingMs, paused])

  const seconds = Math.ceil(left / 1000)
  const points = pointsFor(left)

  return (
    <div className="flex w-full max-w-md flex-col gap-1">
      <div
        role="progressbar"
        aria-label="남은 시간"
        aria-valuemin={0}
        aria-valuemax={TIME_LIMIT_MS / 1000}
        aria-valuenow={seconds}
        className="relative h-4 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-100 ease-linear"
          style={{ width: `${(left / TIME_LIMIT_MS) * 100}%` }}
        />
        {/* 점수가 바뀌는 지점 */}
        <span aria-hidden className="absolute inset-y-0 left-1/3 w-0.5 bg-background" />
        <span aria-hidden className="absolute inset-y-0 left-2/3 w-0.5 bg-background" />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {points > 0 ? `${seconds}초 · 지금 맞히면 ${points}점` : "시간이 끝났어요"}
      </p>
    </div>
  )
}
