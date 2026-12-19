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

  const { pathname } = request.nextUrl
  const isAnonymous = Boolean(user?.is_anonymous)
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`)

  const redirectTo = (path: string, next?: string) => {
    const url = request.nextUrl.clone()
    url.pathname = path
    url.search = ""
    if (next) url.searchParams.set("next", next)
    return NextResponse.redirect(url)
  }

  // 강사 전용: /admin, /settings. 로그인하지 않았으면 로그인으로, 게스트면 수업 화면으로 보낸다.
  // 강사(admin) 여부는 JWT에 없으므로 페이지에서 profiles.role로 한 번 더 확인한다.
  if (under("/admin") || under("/settings")) {
    if (!user) return redirectTo("/auth/login", pathname)
    if (isAnonymous) return redirectTo("/class")
  }

  // 게스트 전용: /class. 로그인하지 않았으면 처음 화면으로 보낸다.
  if (under("/class") && !user) return redirectTo("/")

  // 게스트가 강사 로그인 화면에 오면 수업 화면으로 돌려보낸다.
  if (under("/auth/login") && isAnonymous) return redirectTo("/class")

  // supabaseResponse를 그대로 반환해야 브라우저와 서버의 쿠키가 어긋나지 않는다.
  return supabaseResponse
}
