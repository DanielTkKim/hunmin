import { AdminNav } from "@/components/admin-nav"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase } = await requireAdmin()
  const session = await getOpenSession(supabase)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
      <AdminNav teamBuildingReady={Boolean(session?.team_building_started_at)} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
