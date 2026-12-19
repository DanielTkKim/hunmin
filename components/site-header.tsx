import Link from "next/link"

import { LogoutButton } from "@/components/logout-button"
import { buttonVariants } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/server"

export async function SiteHeader() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims
  const isSignedIn = Boolean(claims)
  const isGuest = Boolean(claims?.is_anonymous)

  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-6">
        <Link href="/" className="font-heading font-semibold">
          한국어 수업
        </Link>
        <nav className="flex items-center gap-2">
          {isSignedIn && isGuest && <LogoutButton label="나가기" />}
          {isSignedIn && !isGuest && (
            <>
              <Link
                href="/admin/class"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                수업 관리
              </Link>
              <Link
                href="/settings"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                설정
              </Link>
              <LogoutButton />
            </>
          )}
          {!isSignedIn && (
            <Link
              href="/auth/login"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              선생님 로그인
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
