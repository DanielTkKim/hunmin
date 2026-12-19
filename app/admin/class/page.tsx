import { AdminDashboard } from "@/components/admin-dashboard"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"

export default async function AdminClassPage() {
  const { supabase } = await requireAdmin()
  const session = await getOpenSession(supabase)

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-6 py-8">
      <AdminDashboard initialSession={session} />
    </main>
  )
}
