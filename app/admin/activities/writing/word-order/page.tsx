import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import {
  WordOrderRunner,
  type RunInfo,
  type SetOption,
} from "@/components/word-order-runner"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import { findActivity } from "@/lib/activities"
import type { ActivityQuestion } from "@/lib/word-order"

type SetRow = { id: string; title: string; set_questions: { count: number }[] }
type RunRow = {
  id: string
  status: RunInfo["status"]
  activity_questions: ActivityQuestion[]
}

export default async function WordOrderActivityPage() {
  const { supabase } = await requireAdmin()
  const activity = findActivity("writing", "word-order")
  const session = await getOpenSession(supabase)

  const { data: setRows } = await supabase
    .from("question_sets")
    .select("id, title, set_questions(count)")
    .order("updated_at", { ascending: false })
    .returns<SetRow[]>()
  const sets: SetOption[] = (setRows ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    questionCount: row.set_questions[0]?.count ?? 0,
  }))

  let initialRun: RunInfo | null = null
  if (session) {
    const { data } = await supabase
      .from("activity_runs")
      .select("id, status, activity_questions(id, position, words, grammar)")
      .eq("session_id", session.id)
      .maybeSingle<RunRow>()
    if (data) {
      initialRun = {
        id: data.id,
        status: data.status,
        questions: [...data.activity_questions].sort((a, b) => a.position - b.position),
      }
    }
  }

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · 쓰기</p>
        <h1 className="font-heading text-xl font-semibold">{activity?.title}</h1>
        <p className="text-sm text-muted-foreground">{activity?.description}</p>
      </div>

      {session ? (
        <WordOrderRunner sessionId={session.id} sets={sets} initialRun={initialRun} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-muted-foreground">
            열려 있는 수업이 없어요. 수업 관리에서 수업을 먼저 시작해 주세요.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/class" className={buttonVariants({ className: "min-h-11" })}>
              수업 관리로 가기
            </Link>
            <Link
              href="/admin/activities/writing/word-order/sets"
              className={buttonVariants({ variant: "outline", className: "min-h-11" })}
            >
              문제 세트 관리
            </Link>
          </div>
        </div>
      )}

      <Link
        href="/admin/activities?tab=writing"
        className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit" })}
      >
        활동 목록으로
      </Link>
    </main>
  )
}
