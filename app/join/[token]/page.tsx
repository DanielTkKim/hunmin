import { redirect } from "next/navigation"

import { JoinForm } from "@/components/join-form"
import { createClient } from "@/lib/supabase/server"

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-3 text-center">
        <h1 className="font-heading text-xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{children}</p>
      </div>
    </main>
  )
}

export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const supabase = await createClient()

  const { data: claimsData } = await supabase.auth.getClaims()
  const claims = claimsData?.claims

  // 선생님 계정으로 로그인한 채 학생 주소를 열었다.
  if (claims && !claims.is_anonymous) {
    return (
      <Notice title="선생님 계정으로 로그인되어 있어요">
        학생으로 들어가려면 먼저 로그아웃해 주세요.
      </Notice>
    )
  }

  // 같은 기기로 다시 열면 이름을 묻지 않고 원래 이름으로 돌아간다.
  if (claims) {
    const { data: resumed } = await supabase.rpc("resume_class_session", {
      p_token: token,
    })
    if (resumed && resumed.length > 0) redirect("/class")
  }

  const { data: isOpen } = await supabase.rpc("class_session_is_open", {
    p_token: token,
  })
  if (!isOpen) {
    return (
      <Notice title="들어갈 수 없어요">
        수업이 끝났어요. 선생님께 새 QR을 받으세요.
      </Notice>
    )
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <JoinForm token={token} />
      </div>
    </main>
  )
}
