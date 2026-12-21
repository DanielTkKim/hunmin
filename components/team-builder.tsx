"use client"

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { useRouter } from "next/navigation"
import { useEffect, useState, useSyncExternalStore } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ManualAddStudents } from "@/components/manual-add-students"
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
  teamCountForSize,
  validateDraft,
  type Destination,
  type Draft,
} from "@/lib/team-building"
import { cn } from "@/lib/utils"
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

const columnId = (index: number) => `team-${index}`
const parseColumnId = (id: string): Destination =>
  id === POOL ? POOL : Number(id.replace("team-", ""))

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
  // 나누는 기준: count는 팀 개수, size는 팀당 인원
  const [splitBy, setSplitBy] = useState<"count" | "size">("count")
  const [teamCountText, setTeamCountText] = useState("")
  const [splitError, setSplitError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)

  useEffect(() => {
    window.localStorage.setItem(draftKey(sessionId), JSON.stringify(draft))
  }, [draft, sessionId])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // 길게 눌러야 끌려서, 짧게 밀어 스크롤할 때는 카드가 따라가지 않는다.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor)
  )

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

  const handleAll = () => {
    setSplitError(null)
    setDraft(allTogether(onlineStudents.map((p) => p.id)))
  }

  const split = (teamCount: number) => {
    const teams = splitIntoTeams(
      onlineStudents.map((p) => p.id),
      teamCount
    )
    if (!teams) {
      setSplitError(
        onlineStudents.length === 0
          ? "접속한 학생이 없어요."
          : `팀 개수는 1부터 ${onlineStudents.length} 사이의 숫자로 써 주세요.`
      )
      return
    }
    setSplitError(null)
    setDraft({ kind: "teams", teams })
  }

  const handleSplit = () => {
    const value = Number(teamCountText)
    if (splitBy === "count") {
      split(value)
      return
    }
    const teamCount = teamCountForSize(onlineStudents.length, value)
    if (teamCount === null) {
      setSplitError(
        onlineStudents.length === 0
          ? "접속한 학생이 없어요."
          : `팀당 인원은 1부터 ${onlineStudents.length} 사이의 숫자로 써 주세요.`
      )
      return
    }
    split(teamCount)
  }
  const handleReshuffle = () => split(draft.teams.length)

  const handleDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id))
  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    if (!event.over) return
    move(String(event.active.id), parseColumnId(String(event.over.id)))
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

  const activeParticipant = activeId ? byId.get(activeId) : undefined
  const dirty = publishedSig !== signature(cleanDraft)
  const status =
    publishedSig === null
      ? "아직 완료하지 않았어요. 완료해야 학생 화면에 보여요."
      : dirty
        ? "바뀐 내용이 있어요. 다시 완료해야 학생 화면에 보여요."
        : "학생 화면에 보이고 있어요."

  const renderCard = (p: Participant, currentIndex: Destination) => (
    <StudentCard
      key={p.id}
      participant={p}
      online={isOnline(p)}
      isNew={!p.added_by_teacher && p.joined_at > startedAt}
      destinations={destinations}
      current={currentIndex}
      onMove={(to) => move(p.id, to)}
      onRemove={p.added_by_teacher ? () => void removeManual(p.id) : undefined}
    />
  )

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
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" className="min-h-11" onClick={handleAll} disabled={!ready}>
            개인 활동
          </Button>

          {/* 팀으로 나누기: 기준 선택, 숫자 입력, 실행이 한 줄에 같은 높이로 놓인다. */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="나누는 기준"
              className="flex h-11 items-center gap-1 rounded-lg border p-1"
            >
              {(
                [
                  ["count", "팀 개수"],
                  ["size", "팀당 인원"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={splitBy === value}
                  onClick={() => {
                    setSplitBy(value)
                    setSplitError(null)
                  }}
                  className={cn(
                    "h-full rounded-md px-3 text-sm",
                    splitBy === value ? "bg-muted font-medium" : "text-muted-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Label htmlFor="team-count" className="sr-only">
              {splitBy === "count" ? "팀 개수" : "팀당 인원"}
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="team-count"
                inputMode="numeric"
                className="h-11 w-16 text-center"
                value={teamCountText}
                onChange={(e) => setTeamCountText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSplit()
                }}
              />
              <span aria-hidden className="text-sm text-muted-foreground">
                {splitBy === "count" ? "개" : "명"}
              </span>
            </div>
            <Button className="min-h-11" onClick={handleSplit} disabled={!ready}>
              나누기
            </Button>
            {draft.kind === "teams" && draft.teams.length > 0 && (
              <Button
                variant="outline"
                className="min-h-11"
                onClick={handleReshuffle}
                disabled={!ready}
              >
                다시 섞기
              </Button>
            )}
          </div>

          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setDraft((current) => addTeam(current))}
          >
            팀 추가
          </Button>
        </div>
        {splitError && (
          <p role="alert" className="text-sm text-destructive">
            {splitError}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          학생 카드를 끌어서 옮길 수 있어요. 휴대폰에서는 카드를 길게 누른 채로 끌거나, 카드 옆의 선택 상자로 옮기세요.
        </p>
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

      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Column id={POOL} title="미배정" count={pool.length} testId="pool">
            {pool.length === 0 ? (
              <p className="text-sm text-muted-foreground">미배정 학생이 없어요.</p>
            ) : (
              pool.map((p) => renderCard(p, POOL))
            )}
          </Column>

          {cleanDraft.teams.map((team, index) => (
            <Column
              key={index}
              id={columnId(index)}
              title={draft.kind === "all" ? "전체 활동" : `${index + 1}팀`}
              count={team.length}
              testId={`team-${index + 1}`}
            >
              {team.length === 0 ? (
                <div className="flex flex-col items-start gap-2">
                  <p className="text-sm text-muted-foreground">여기로 학생을 끌어 오세요.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => setDraft((current) => removeTeam(current, index))}
                  >
                    빈 팀 지우기
                  </Button>
                </div>
              ) : (
                team
                  .map((id) => byId.get(id))
                  .filter((p): p is Participant => Boolean(p))
                  .map((p) => renderCard(p, index))
              )}
            </Column>
          ))}
        </div>

        <DragOverlay>
          {activeParticipant ? (
            <span className="inline-flex min-h-11 items-center rounded-md border bg-background px-3 text-sm shadow-lg">
              {activeParticipant.nickname}
            </span>
          ) : null}
        </DragOverlay>
      </DndContext>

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

function Column({
  id,
  title,
  count,
  testId,
  children,
}: {
  id: string
  title: string
  count: number
  testId: string
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id })

  // details로 감싸서 휴대폰에서 칸을 접었다 펼 수 있다.
  return (
    <details open className="rounded-lg border" data-testid={testId}>
      <summary className="flex min-h-11 cursor-pointer items-center justify-between px-3 font-medium">
        <span>{title}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{count}명</span>
      </summary>
      <div
        ref={setNodeRef}
        className={cn("flex min-h-24 flex-wrap content-start gap-2 p-3", isOver && "bg-muted")}
      >
        {children}
      </div>
    </details>
  )
}

function StudentCard({
  participant,
  online,
  isNew,
  destinations,
  current,
  onMove,
  onRemove,
}: {
  participant: Participant
  online: boolean
  isNew: boolean
  destinations: { value: Destination; label: string }[]
  current: Destination
  onMove: (to: Destination) => void
  onRemove?: () => void
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: participant.id,
  })

  return (
    <div className="flex items-center gap-1">
      <div
        ref={setNodeRef}
        {...listeners}
        {...attributes}
        className={cn(
          "inline-flex min-h-11 cursor-grab touch-manipulation items-center gap-2 rounded-md border bg-background px-3 text-sm select-none",
          !online && "text-muted-foreground opacity-60",
          isDragging && "opacity-30"
        )}
      >
        <span>{participant.nickname}</span>
        {isNew && (
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
            새로 들어옴
          </span>
        )}
        {participant.added_by_teacher && (
          <span className="text-xs text-muted-foreground">직접 추가</span>
        )}
        {!online && <span className="text-xs">연결 끊김</span>}
      </div>
      {onRemove && (
        <button
          type="button"
          aria-label={`${participant.nickname} 지우기`}
          onClick={onRemove}
          className="inline-flex size-11 items-center justify-center rounded-md border text-sm text-muted-foreground hover:bg-muted"
        >
          ×
        </button>
      )}
      {/* 끌기가 불편한 화면을 위한 대체 조작. 큰 화면에서는 숨긴다. */}
      <select
        aria-label={`${participant.nickname} 옮기기`}
        className="h-11 w-20 rounded-md border bg-background px-1 text-sm lg:hidden"
        value={String(current)}
        onChange={(e) => {
          const raw = e.target.value
          onMove(raw === POOL ? POOL : Number(raw))
        }}
      >
        {destinations.map((d) => (
          <option key={String(d.value)} value={String(d.value)}>
            {d.label}
          </option>
        ))}
      </select>
    </div>
  )
}
