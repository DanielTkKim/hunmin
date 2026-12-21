import { rankScores } from "@/lib/chosung"
import { cn } from "@/lib/utils"

// 점수를 1위부터 위에서 아래로 보여 주는 가로 막대. 강사와 학생 화면이 함께 쓴다.
export function ScoreRanking({
  title,
  rows,
  highlight,
}: {
  title: string
  rows: { name: string; score: number }[]
  // 강조할 이름(학생 화면의 본인)
  highlight?: string
}) {
  const ranked = rankScores(rows)
  const max = Math.max(1, ...ranked.map((row) => row.score))

  return (
    <section aria-label={title} className="flex w-full max-w-md flex-col gap-3 text-left">
      <h2 className="text-center font-heading text-2xl font-semibold">{title}</h2>
      {ranked.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">아직 점수가 없어요.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {ranked.map((row) => (
            <li key={row.name} className="flex flex-col gap-1">
              <div
                className={cn(
                  "flex items-baseline gap-2 text-sm",
                  (row.rank === 1 && row.score > 0) || row.name === highlight
                    ? "font-semibold"
                    : undefined
                )}
              >
                <span className="w-10 shrink-0 tabular-nums">{row.rank}위</span>
                <span className="min-w-0 flex-1 truncate">
                  {row.name}
                  {row.name === highlight && " (나)"}
                </span>
                <span className="tabular-nums">{row.score}점</span>
              </div>
              {/* 값은 위의 글자가 알려 주므로 막대는 화면 낭독기에서 뺀다. */}
              <div aria-hidden className="h-3 w-full rounded-r bg-muted">
                <div
                  className="h-full rounded-r bg-primary transition-[width]"
                  style={{ width: `${(row.score / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
