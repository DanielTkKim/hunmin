import { cache } from "react"
import { redirect } from "next/navigation"
import type { SupabaseClient } from "@supabase/supabase-js"

import type { ClassSession } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/server"

// 인가 판단은 서버에서 검증한 신원과 profiles.role로만 한다.
// layout은 화면을 오갈 때 다시 실행되지 않으므로, layout과 각 page가 모두 이 함수를 부른다.
// cache()라서 한 요청 안에서는 한 번만 확인한다.
export const requireAdmin = cache(async () => {
  const supabase = await createClient()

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
