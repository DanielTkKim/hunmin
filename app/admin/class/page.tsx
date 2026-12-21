import { AdminDashboard } from "@/components/admin-dashboard"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import { createClient } from "@/lib/supabase/server"

export default async function AdminClassPage() {
  // 강사 확인과 열린 수업 조회를 동시에 시작한다. 조회는 RLS가 막으므로 강사가 아니면 빈 결과만 온다.
  const supabase = await createClient()
  const [, session] = await Promise.all([requireAdmin(), getOpenSession(supabase)])

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-6 py-8">
      <AdminDashboard initialSession={session} />
    </main>
  )
}
