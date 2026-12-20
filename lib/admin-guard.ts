import { cache } from "react"
import { redirect } from "next/navigation"
import type { SupabaseClient } from "@supabase/supabase-js"

import type { ClassSession } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/server"

// 인가 판단은 서버에서 검증한 신원과 권한(role)으로만 한다.
// layout은 화면을 오갈 때 다시 실행되지 않으므로, layout과 각 page가 모두 이 함수를 부른다.
// cache()라서 한 요청 안에서는 한 번만 확인한다.
//
// 권한은 토큰의 user_role 클레임을 먼저 본다(Custom Access Token Hook이 넣는다).
// 클레임이 없으면(훅이 꺼져 있거나 훅을 켜기 전에 받은 토큰) profiles를 조회해서 확인한다.
// 클레임은 토큰을 새로 받을 때 갱신되지만, 데이터 접근은 RLS가 profiles.role로 따로 막는다.
export const requireAdmin = cache(async () => {
  const supabase = await createClient()

  const { data: claimsData } = await supabase.auth.getClaims()
  const claims = claimsData?.claims
  if (!claims) redirect("/auth/login?next=/admin")
  if (claims.is_anonymous) redirect("/class")

  const tokenRole = typeof claims.user_role === "string" ? claims.user_role : null
  let role = tokenRole
  if (role === null) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", claims.sub)
      .single()
    role = profile?.role ?? null
  }
  if (role !== "admin") redirect("/auth/login")

  return { supabase, userId: claims.sub }
})

// RLS 덕분에 자기 세션만 읽힌다. 12시간이 지났으면 열린 세션으로 보지 않는다.
export const getOpenSession = async (supabase: SupabaseClient) => {
  const { data } = await supabase
    .from("class_sessions")
    .select("*")
    .eq("status", "open")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle<ClassSession>()
  return data
}
