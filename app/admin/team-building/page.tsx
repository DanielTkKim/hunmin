import Link from "next/link"

import { TeamBuilder } from "@/components/team-builder"
import { buttonVariants } from "@/components/ui/button"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import type { Draft } from "@/lib/team-building"

type PublishedBuild = {
  mode: "all" | "teams"
  teams: { number: number; team_members: { participant_id: string }[] }[]
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-3 text-center">
        <h1 className="font-heading text-xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{children}</p>
        <Link href="/admin/class" className={buttonVariants({ variant: "outline" })}>
          수업 관리로 가기
        </Link>
      </div>
    </main>
  )
}

export default async function TeamBuildingPage() {
  const { supabase } = await requireAdmin()
  const session = await getOpenSession(supabase)

  if (!session) {
    return (
      <Notice title="열려 있는 수업이 없어요">
        수업 관리에서 수업을 먼저 시작해 주세요.
      </Notice>
    )
  }
  if (!session.team_building_started_at) {
    return (
      <Notice title="아직 팀 빌딩을 할 수 없어요">
        학생이 들어오면 수업 관리에서 입장 완료를 눌러 주세요.
      </Notice>
    )
  }

  // 이미 완료한 구성이 있으면 초안이 없을 때 그 구성에서 이어서 한다.
  const { data: build } = await supabase
    .from("team_builds")
    .select("mode, teams(number, team_members(participant_id))")
    .eq("session_id", session.id)
    .maybeSingle<PublishedBuild>()

  const published: Draft | null = build
    ? {
        kind: build.mode,
        teams: [...build.teams]
          .sort((a, b) => a.number - b.number)
          .map((team) => team.team_members.map((m) => m.participant_id)),
      }
    : null

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <TeamBuilder
        sessionId={session.id}
        startedAt={session.team_building_started_at}
        published={published}
      />
    </main>
  )
}
