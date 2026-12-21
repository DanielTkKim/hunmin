import Link from "next/link"

import { AdminDashboard } from "@/components/admin-dashboard"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import { createClient } from "@/lib/supabase/server"

export default async function AdminClassPage() {
  // 강사 확인과 열린 수업 조회를 동시에 시작한다. 조회는 RLS가 막으므로 강사가 아니면 빈 결과만 온다.
  const supabase = await createClient()
  const [, session] = await Promise.all([requireAdmin(), getOpenSession(supabase)])

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-6 py-8">
      <AdminDashboard initialSession={session} />
      {/* 수업을 열지 않아도 쓸 수 있는 팀 나누기(team-building-spec.md §13). */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium tracking-normal">팀만 나누기</CardTitle>
          <CardDescription>
            수업을 열지 않고, 미리 적어 둔 학생 목록으로 팀을 나눠요.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/admin/quick-teams"
            className={buttonVariants({ variant: "outline", className: "min-h-11" })}
          >
            팀 나누기
          </Link>
        </CardContent>
      </Card>
    </main>
  )
}
