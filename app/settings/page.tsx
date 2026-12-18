import { redirect } from "next/navigation"

import { SettingsForm } from "@/components/settings-form"
import { createClient } from "@/lib/supabase/server"

export default async function SettingsPage() {
  const supabase = await createClient()

  // 인가 판단은 서버에서 검증한 신원으로만 한다.
  const { data: claimsData } = await supabase.auth.getClaims()
  const claims = claimsData?.claims
  if (!claims) {
    redirect("/auth/login?next=/settings")
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, email")
    .eq("id", claims.sub)
    .single()

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-sm">
        <SettingsForm
          userId={claims.sub}
          email={profile?.email ?? String(claims.email ?? "")}
          initialDisplayName={profile?.display_name ?? ""}
        />
      </div>
    </main>
  )
}
