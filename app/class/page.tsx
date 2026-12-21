import { redirect } from "next/navigation"

import { ClassLive } from "@/components/class-live"
import type { MyPlay } from "@/lib/chosung"
import { toMyTeam } from "@/lib/class-session"
import { toMyActivity } from "@/lib/word-order"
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

export default async function ClassPage() {
  const supabase = await createClient()

  const { data: claimsData } = await supabase.auth.getClaims()
  const claims = claimsData?.claims
  if (!claims) redirect("/")
  // 선생님 계정은 수업 관리 화면을 쓴다.
  if (!claims.is_anonymous) redirect("/admin")

  const { data } = await supabase.rpc("my_class_session")
  const mine = data?.[0]

  if (!mine) {
    return (
      <Notice title="아직 수업에 들어오지 않았어요">
        선생님이 보여 주는 QR 코드를 휴대폰으로 찍어 주세요.
      </Notice>
    )
  }

  if (!mine.out_is_open) {
    return (
      <Notice title="수업이 끝났어요">
        다음 수업에는 선생님께 새 QR을 받아서 들어오세요.
      </Notice>
    )
  }

  const { data: teamRows } = await supabase.rpc("my_team")
  const { data: activityRows } = await supabase.rpc("my_activity")
  const { data: play } = await supabase.rpc("my_play")

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-heading text-2xl font-semibold">
        안녕하세요, <span data-testid="my-nickname">{mine.out_nickname}</span>님
      </h1>
      <ClassLive
        sessionId={mine.out_session_id}
        userId={claims.sub}
        nickname={mine.out_nickname}
        initialTeam={toMyTeam(teamRows)}
        initialActivity={toMyActivity(activityRows)}
        initialPlay={play as MyPlay | null}
      />
    </main>
  )
}
