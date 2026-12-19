import { redirect } from "next/navigation"

import { AdminDashboard } from "@/components/admin-dashboard"
import type { ClassSession } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/server"

export default async function AdminPage() {
  const supabase = await createClient()

  // 인가 판단은 서버에서 검증한 신원과 profiles.role로만 한다.
  const { data: claimsData } = await supabase.auth.getClaims()
  const claims = claimsData?.claims
  if (!claims) redirect("/auth/login?next=/admin")
  if (claims.is_anonymous) redirect("/class")

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", claims.sub)
    .single()
  if (profile?.role !== "admin") redirect("/auth/login")

  // RLS 덕분에 자기 세션만 읽힌다. 12시간이 지났으면 열린 세션으로 보지 않는다.
  const { data: session } = await supabase
    .from("class_sessions")
    .select("*")
    .eq("status", "open")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle<ClassSession>()

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
      <AdminDashboard initialSession={session} />
    </main>
  )
}
