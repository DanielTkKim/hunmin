import { AdminNav } from "@/components/admin-nav"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import { createClient } from "@/lib/supabase/server"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // 강사 확인과 열린 수업 조회를 동시에 시작한다. 조회는 RLS가 막으므로 강사가 아니면 빈 결과만 온다.
  const supabase = await createClient()
  const [, session] = await Promise.all([requireAdmin(), getOpenSession(supabase)])

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
      <AdminNav teamBuildingReady={Boolean(session?.team_building_started_at)} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
