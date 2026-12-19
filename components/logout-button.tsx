"use client"

import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"

export function LogoutButton({ label = "로그아웃" }: { label?: string }) {
  const router = useRouter()

  const logout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push("/")
    // 공용 헤더는 서버에서 렌더링되므로 새로 고침해야 로그아웃 상태가 반영된다.
    router.refresh()
  }

  return (
    <Button variant="outline" size="sm" onClick={logout}>
      {label}
    </Button>
  )
}
