import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  // 요청마다 새 클라이언트를 만든다. 전역 변수에 두지 않는다.
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // createServerClient와 getClaims 사이에 다른 코드를 넣지 않는다.
  // getClaims를 지우면 SSR에서 세션이 갱신되지 않아 사용자가 임의로 로그아웃될 수 있다.
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims

  // 보호 대상은 /settings뿐이다.
  const { pathname } = request.nextUrl
  const isProtected = pathname === "/settings" || pathname.startsWith("/settings/")
  if (!user && isProtected) {
    const url = request.nextUrl.clone()
    url.pathname = "/auth/login"
    url.search = ""
    url.searchParams.set("next", pathname)
    return NextResponse.redirect(url)
  }

  // supabaseResponse를 그대로 반환해야 브라우저와 서버의 쿠키가 어긋나지 않는다.
  return supabaseResponse
}
