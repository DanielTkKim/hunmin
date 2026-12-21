"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import { ManualAddStudents } from "@/components/manual-add-students"
import { SplitControls, StudentCard, TeamBoard } from "@/components/team-board"
import { isPresent, publishErrorMessage, type Participant } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"
import {
  addTeam,
  addToAll,
  allTogether,
  moveStudent,
  POOL,
  removeTeam,
  splitIntoTeams,
  validateDraft,
  type Destination,
  type Draft,
} from "@/lib/team-building"
import { useClassChannel } from "@/lib/use-class-channel"

const noopSubscribe = () => () => {}

// 초안을 브라우저에 저장해 두는 이유: 새로고침하거나 휴대폰 화면이 꺼져도 이어서 하려고.
const draftKey = (sessionId: string) => `team-draft:${sessionId}`

const isDraft = (value: unknown): value is Draft => {
  if (typeof value !== "object" || value === null) return false
  const { kind, teams } = value as Record<string, unknown>
  return (
    (kind === "all" || kind === "teams") &&
    Array.isArray(teams) &&
    teams.every(
      (team) => Array.isArray(team) && team.every((id) => typeof id === "string")
    )
  )
}

const loadDraft = (sessionId: string): Draft | null => {
  try {
    const raw = window.localStorage.getItem(draftKey(sessionId))
    const parsed: unknown = raw ? JSON.parse(raw) : null
    return isDraft(parsed) ? parsed : null
  } catch {
    return null
  }
}

// 팀 안의 순서는 의미가 없으므로 정렬해서 비교한다.
const signature = (draft: Draft) =>
  JSON.stringify({ k: draft.kind, t: draft.teams.map((team) => [...team].sort()) })

export function TeamBuilder(props: {
  sessionId: string
  startedAt: string
  published: Draft | null
}) {
  // localStorage는 브라우저에만 있다. 서버 HTML과 어긋나지 않게 마운트된 뒤에 그린다.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
  if (!mounted) {
    return <p className="text-sm text-muted-foreground">불러오는 중...</p>
  }
  return <Builder {...props} />
}

function Builder({
  sessionId,
  startedAt,
  published,
}: {
  sessionId: string
  startedAt: string
  published: Draft | null
}) {
  const { participants, onlineIds, connected, notifyTeamChanged, reload } =
    useClassChannel(sessionId)

  const router = useRouter()

  const [draft, setDraft] = useState<Draft>(
    () => loadDraft(sessionId) ?? published ?? { kind: "teams", teams: [] }
  )
  const [publishedSig, setPublishedSig] = useState<string | null>(() =>
    published ? signature(published) : null
  )
  const [confirming, setConfirming] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)

  useEffect(() => {
    window.localStorage.setItem(draftKey(sessionId), JSON.stringify(draft))
  }, [draft, sessionId])

  const byId = new Map(participants.map((p) => [p.id, p]))
  const isOnline = (p: Participant) => isPresent(p, onlineIds)

  const removeManual = async (id: string) => {
    const supabase = createClient()
    const { error } = await supabase.rpc("remove_manual_participant", {
      p_participant_id: id,
    })
    if (!error) await reload()
  }

  // 명단에 없는 id(지난 초안에 남은 것 등)는 화면과 저장에서 뺀다.
  const cleanDraft: Draft = {
    kind: draft.kind,
    teams: draft.teams.map((team) => team.filter((id) => byId.has(id))),
  }
  const assigned = new Set(cleanDraft.teams.flat())
  const onlineStudents = participants.filter(isOnline)
  const pool = onlineStudents.filter((p) => !assigned.has(p.id))
  const problem = validateDraft(cleanDraft)
  const ready = connected && participants.length > 0

  const move = (id: string, to: Destination) =>
    setDraft((current) => moveStudent(current, id, to))

  const handleAll = () => setDraft(allTogether(onlineStudents.map((p) => p.id)))

  const split = (teamCount: number) => {
    const teams = splitIntoTeams(
      onlineStudents.map((p) => p.id),
      teamCount
    )
    if (teams) setDraft({ kind: "teams", teams })
  }

  const publish = async () => {
    setPublishing(true)
    setPublishError(null)
    const supabase = createClient()
    const { error } = await supabase.rpc("publish_team_build", {
      p_session_id: sessionId,
      p_mode: cleanDraft.kind,
      p_teams: cleanDraft.teams,
    })
    if (error) {
      setPublishing(false)
      setConfirming(false)
      setPublishError(publishErrorMessage(error.message))
      return
    }
    setPublishedSig(signature(cleanDraft))
    // 화면을 옮기면 채널이 닫히므로 학생에게 먼저 알린다. 버튼은 넘어갈 때까지 눌리지 않게 둔다.
    await notifyTeamChanged()
    router.push("/admin/activities")
  }

  const handleComplete = () => {
    if (problem) return
    if (pool.length > 0 && !confirming) {
      setConfirming(true)
      return
    }
    void publish()
  }

  const destinations = [
    { value: POOL as Destination, label: "미배정" },
    ...draft.teams.map((_, i) => ({
      value: i as Destination,
      label: draft.kind === "all" ? "전체 활동" : `${i + 1}팀`,
    })),
  ]

  const dirty = publishedSig !== signature(cleanDraft)
  const status =
    publishedSig === null
      ? "아직 완료하지 않았어요. 완료해야 학생 화면에 보여요."
      : dirty
        ? "바뀐 내용이 있어요. 다시 완료해야 학생 화면에 보여요."
        : "학생 화면에 보이고 있어요."

  const renderCard = (id: string, currentIndex: Destination) => {
    const p = byId.get(id)
    if (!p) return null
    const online = isOnline(p)
    return (
      <StudentCard
        key={p.id}
        id={p.id}
        name={p.nickname}
        dimmed={!online}
        destinations={destinations}
        current={currentIndex}
        onMove={(to) => move(p.id, to)}
        onRemove={p.added_by_teacher ? () => void removeManual(p.id) : undefined}
      >
        {!p.added_by_teacher && p.joined_at > startedAt && (
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
            새로 들어옴
          </span>
        )}
        {p.added_by_teacher && <span className="text-xs text-muted-foreground">직접 추가</span>}
        {!online && <span className="text-xs">연결 끊김</span>}
      </StudentCard>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-semibold">팀 빌딩</h1>
        <p className="text-sm text-muted-foreground">
          지금 접속 중인 학생{" "}
          <span data-testid="online-total" className="tabular-nums">
            {onlineStudents.length}
          </span>
          명
          {!connected && " · 연결하는 중..."}
        </p>
      </header>

      <section aria-label="팀 만들기" className="flex flex-col gap-4 rounded-lg border p-4">
        <SplitControls
          total={onlineStudents.length}
          emptyMessage="접속한 학생이 없어요."
          disabled={!ready}
          onSplit={split}
          onReshuffle={
            draft.kind === "teams" && draft.teams.length > 0
              ? () => split(draft.teams.length)
              : undefined
          }
          before={
            <Button variant="outline" className="min-h-11" onClick={handleAll} disabled={!ready}>
              개인 활동
            </Button>
          }
          after={
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => setDraft((current) => addTeam(current))}
            >
              팀 추가
            </Button>
          }
        />
      </section>

      <details className="rounded-lg border">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 font-medium">
          학생 직접 추가
        </summary>
        <div className="p-2">
          <ManualAddStudents sessionId={sessionId} onChanged={reload} />
        </div>
      </details>

      {draft.kind === "all" && pool.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
          <p className="text-sm">새로 접속한 학생 {pool.length}명이 아직 전체에 들어 있지 않아요.</p>
          <Button
            size="sm"
            className="min-h-11"
            onClick={() => setDraft((current) => addToAll(current, pool.map((p) => p.id)))}
          >
            전체에 추가
          </Button>
        </div>
      )}

      <TeamBoard
        pool={pool.map((p) => p.id)}
        teams={cleanDraft.teams}
        teamTitle={(index) => (draft.kind === "all" ? "전체 활동" : `${index + 1}팀`)}
        nameOf={(id) => byId.get(id)?.nickname}
        renderCard={renderCard}
        onMove={move}
        onRemoveTeam={(index) => setDraft((current) => removeTeam(current, index))}
      />

      <section
        aria-label="완료"
        className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t bg-background px-4 py-3 sm:-mx-6 sm:px-6"
      >
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {status}
        </p>
        {problem === "empty_team" && (
          <p className="text-sm text-destructive">학생이 없는 팀이 있어요. 빈 팀을 지워 주세요.</p>
        )}
        {publishError && (
          <p role="alert" className="text-sm text-destructive">
            {publishError}
          </p>
        )}
        {confirming ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm">
              아직 팀이 없는 학생이 {pool.length}명 있어요. 그대로 완료할까요?
            </p>
            <Button className="min-h-11" onClick={() => void publish()} disabled={publishing}>
              그대로 완료
            </Button>
            <Button variant="outline" className="min-h-11" onClick={() => setConfirming(false)}>
              취소
            </Button>
          </div>
        ) : (
          <Button
            className="min-h-11 w-fit"
            onClick={handleComplete}
            disabled={!ready || problem !== null || publishing}
          >
            {publishing ? "저장하는 중..." : "팀 빌딩 완료"}
          </Button>
        )}
      </section>
    </div>
  )
}
