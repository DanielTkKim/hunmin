import { QuestionSetEditor } from "@/components/question-set-editor"
import { requireAdmin } from "@/lib/admin-guard"

export default async function NewQuestionSetPage() {
  await requireAdmin()

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · 쓰기 · 문제 세트</p>
        <h1 className="font-heading text-xl font-semibold">새 세트 만들기</h1>
      </div>
      <QuestionSetEditor setId={null} initialTitle="" initialQuestions={[]} />
    </main>
  )
}
