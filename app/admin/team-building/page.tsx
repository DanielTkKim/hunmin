import Link from "next/link"

import { TeamBuilder } from "@/components/team-builder"
import { buttonVariants } from "@/components/ui/button"
import { getOpenSession, requireAdmin } from "@/lib/admin-guard"
import { createClient } from "@/lib/supabase/server"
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
  // 강사 확인, 열린 수업, 완료한 구성 조회를 동시에 시작한다. 조회는 RLS가 막으므로 강사가 아니면 빈 결과만 온다.
  // 구성은 열린 수업에 속한 것만 한 번에 가져와서 수업 id를 기다리지 않는다.
  const supabase = await createClient()
  const [, session, buildResult] = await Promise.all([
    requireAdmin(),
    getOpenSession(supabase),
    supabase
      .from("team_builds")
      .select("mode, teams(number, team_members(participant_id)), class_sessions!inner(status, expires_at)")
      .eq("class_sessions.status", "open")
      .gt("class_sessions.expires_at", new Date().toISOString())
      .maybeSingle<PublishedBuild>(),
  ])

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
  const build = buildResult.data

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
