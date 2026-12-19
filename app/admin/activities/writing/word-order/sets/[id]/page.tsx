import { notFound } from "next/navigation"

import { QuestionSetEditor } from "@/components/question-set-editor"
import { requireAdmin } from "@/lib/admin-guard"
import type { WordOrderQuestion } from "@/lib/word-order"

type SetRow = {
  id: string
  title: string
  set_questions: { position: number; words: string[]; grammar: string | null }[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function EditQuestionSetPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { supabase } = await requireAdmin()
  const { id } = await params
  // 잘못된 주소는 DB에 묻기 전에 404로 보낸다.
  if (!UUID.test(id)) notFound()

  const { data } = await supabase
    .from("question_sets")
    .select("id, title, set_questions(position, words, grammar)")
    .eq("id", id)
    .maybeSingle<SetRow>()
  if (!data) notFound()

  const questions: WordOrderQuestion[] = [...data.set_questions]
    .sort((a, b) => a.position - b.position)
    .map((q) => ({ words: q.words, grammar: q.grammar }))

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · 쓰기 · 문제 세트</p>
        <h1 className="font-heading text-xl font-semibold">세트 고치기</h1>
      </div>
      <QuestionSetEditor
        key={data.id}
        setId={data.id}
        initialTitle={data.title}
        initialQuestions={questions}
      />
    </main>
  )
}
