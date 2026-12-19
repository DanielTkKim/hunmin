import { redirect } from "next/navigation"

import { LoginForm } from "@/components/login-form"
import { createClient } from "@/lib/supabase/server"

export default async function Page() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims

  // 강사로 이미 로그인했다면 바로 수업 관리로 보낸다.
  // 강사가 아닌 계정은 로그인 화면을 그대로 보여 준다. 여기서 /admin으로 보내면
  // /admin이 다시 로그인으로 돌려보내 무한히 오갈 수 있다.
  if (claims && !claims.is_anonymous) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", claims.sub)
      .single()
    if (profile?.role === "admin") redirect("/admin")
  }

  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <LoginForm />
      </div>
    </div>
  )
}
