"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"

export type SetSummary = { id: string; title: string; questionCount: number; updatedAt: string }

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" }).format(new Date(iso))

export function QuestionSetList({ sets }: { sets: SetSummary[] }) {
  const router = useRouter()
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const remove = async (id: string) => {
    setBusy(true)
    setError(null)
    const supabase = createClient()
    const { error: deleteError } = await supabase.from("question_sets").delete().eq("id", id)
    setBusy(false)
    if (deleteError) {
      setError("잘 안 됐어요. 잠시 뒤에 다시 해 주세요.")
      return
    }
    setConfirmingId(null)
    router.refresh()
  }

  if (sets.length === 0) {
    return <p className="text-sm text-muted-foreground">아직 문제 세트가 없어요.</p>
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {sets.map((set) => (
          <li key={set.id} className="flex flex-col gap-3 rounded-lg border p-4" data-testid="set-row">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium break-words">{set.title}</p>
                <p className="text-sm text-muted-foreground">
                  문제 {set.questionCount}개 · {formatDate(set.updatedAt)}에 고쳤어요
                </p>
              </div>
              <div className="flex gap-2">
                <Link
                  href={`/admin/activities/writing/word-order/sets/${set.id}`}
                  className={buttonVariants({ variant: "outline", className: "min-h-11" })}
                >
                  열기
                </Link>
                <Button
                  variant="outline"
                  className="min-h-11"
                  aria-label={`${set.title} 지우기`}
                  onClick={() => setConfirmingId(set.id)}
                  disabled={busy}
                >
                  지우기
                </Button>
              </div>
            </div>

            {confirmingId === set.id && (
              <div
                role="alertdialog"
                aria-label="세트 지우기 확인"
                className="flex flex-col gap-3 rounded-md border border-destructive/40 p-3"
              >
                <p className="text-sm">
                  &quot;{set.title}&quot; 세트를 지울까요? 되돌릴 수 없어요. 이미 시작한 활동에는 영향이 없어요.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    className="min-h-11"
                    onClick={() => void remove(set.id)}
                    disabled={busy}
                  >
                    지우기
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-11"
                    onClick={() => setConfirmingId(null)}
                    disabled={busy}
                  >
                    취소
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
