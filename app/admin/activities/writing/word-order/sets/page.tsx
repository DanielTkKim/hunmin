import Link from "next/link"

import { QuestionSetList, type SetSummary } from "@/components/question-set-list"
import { buttonVariants } from "@/components/ui/button"
import { requireAdmin } from "@/lib/admin-guard"

type SetRow = {
  id: string
  title: string
  updated_at: string
  set_questions: { count: number }[]
}

export default async function QuestionSetsPage() {
  const { supabase } = await requireAdmin()

  // RLS 덕분에 자기 세트만 읽힌다.
  const { data } = await supabase
    .from("question_sets")
    .select("id, title, updated_at, set_questions(count)")
    .order("updated_at", { ascending: false })
    .returns<SetRow[]>()

  const sets: SetSummary[] = (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    questionCount: row.set_questions[0]?.count ?? 0,
    updatedAt: row.updated_at,
  }))

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · 쓰기 · 단어 순서에 맞춰 문장 쓰기</p>
        <h1 className="font-heading text-xl font-semibold">문제 세트</h1>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/admin/activities/writing/word-order/sets/new"
          className={buttonVariants({ className: "min-h-11" })}
        >
          새 세트 만들기
        </Link>
        <Link
          href="/admin/activities/writing/word-order"
          className={buttonVariants({ variant: "outline", className: "min-h-11" })}
        >
          활동으로 돌아가기
        </Link>
      </div>

      <QuestionSetList sets={sets} />
    </main>
  )
}
