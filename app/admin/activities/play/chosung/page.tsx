import Link from "next/link"

import { ChosungRunner } from "@/components/chosung-runner"
import { buttonVariants } from "@/components/ui/button"
import { findActivity } from "@/lib/activities"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import { createClient } from "@/lib/supabase/server"

export default async function ChosungPage() {
  const activity = findActivity("play", "chosung")
  const supabase = await createClient()
  const [, session] = await Promise.all([requireAdmin(), getOpenSession(supabase)])

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · 놀이</p>
        <h1 className="font-heading text-xl font-semibold">{activity?.title}</h1>
        <p className="text-sm text-muted-foreground">{activity?.description}</p>
      </div>

      {session ? (
        <ChosungRunner sessionId={session.id} />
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
              href="/admin/activities/play/chosung/sets"
              className={buttonVariants({ variant: "outline", className: "min-h-11" })}
            >
              단어 세트 관리
            </Link>
          </div>
        </div>
      )}

      <Link
        href="/admin/activities?tab=play"
        className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit" })}
      >
        활동 목록으로
      </Link>
    </main>
  )
}
