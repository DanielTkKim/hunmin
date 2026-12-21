"use client"

// 팀 빌딩과 수업 없는 팀 나누기가 함께 쓰는 화면 조각: 나누기 조작, 팀 칸, 학생 카드.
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
} from "@dnd-kit/core"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { POOL, teamCountForSize, type Destination } from "@/lib/team-building"
import { cn } from "@/lib/utils"

const columnId = (index: number) => `team-${index}`
const parseColumnId = (id: string): Destination =>
  id === POOL ? POOL : Number(id.replace("team-", ""))

// 팀으로 나누기: 기준 선택, 숫자 입력, 실행이 한 줄에 같은 높이로 놓인다.
export function SplitControls({
  total,
  emptyMessage,
  disabled,
  onSplit,
  onReshuffle,
  before,
  after,
}: {
  // 나눌 학생 수
  total: number
  emptyMessage: string
  disabled: boolean
  onSplit: (teamCount: number) => void
  // 나눠 둔 팀이 있을 때만 준다.
  onReshuffle?: () => void
  before?: React.ReactNode
  after?: React.ReactNode
}) {
  // 나누는 기준: count는 팀 개수, size는 팀당 인원
  const [splitBy, setSplitBy] = useState<"count" | "size">("count")
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)

  const handleSplit = () => {
    const value = Number(text)
    const teamCount =
      splitBy === "count"
        ? Number.isInteger(value) && value >= 1 && value <= total
          ? value
          : null
        : teamCountForSize(total, value)
    if (teamCount === null) {
      const label = splitBy === "count" ? "팀 개수는" : "팀당 인원은"
      setError(total === 0 ? emptyMessage : `${label} 1부터 ${total} 사이의 숫자로 써 주세요.`)
      return
    }
    setError(null)
    onSplit(teamCount)
  }

  return (
    <>
      {/* 다른 조작을 누르면 지난 오류 문구를 지운다. */}
      <div className="flex flex-wrap items-center gap-3" onClickCapture={() => setError(null)}>
        {before}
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
                onClick={() => setSplitBy(value)}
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
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSplit()
              }}
            />
            <span aria-hidden className="text-sm text-muted-foreground">
              {splitBy === "count" ? "개" : "명"}
            </span>
          </div>
          <Button className="min-h-11" onClick={handleSplit} disabled={disabled}>
            나누기
          </Button>
          {onReshuffle && (
            <Button variant="outline" className="min-h-11" onClick={onReshuffle} disabled={disabled}>
              다시 섞기
            </Button>
          )}
        </div>
        {after}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        학생 카드를 끌어서 옮길 수 있어요. 휴대폰에서는 카드를 길게 누른 채로 끌거나, 카드 옆의 선택 상자로 옮기세요.
      </p>
    </>
  )
}

// 미배정 칸과 팀 칸. 카드를 끌어 칸 사이로 옮긴다.
export function TeamBoard({
  pool,
  teams,
  teamTitle,
  nameOf,
  renderCard,
  onMove,
  onRemoveTeam,
}: {
  // 미배정 학생 id
  pool: string[]
  teams: string[][]
  teamTitle: (index: number) => string
  nameOf: (id: string) => string | undefined
  renderCard: (id: string, current: Destination) => React.ReactNode
  onMove: (id: string, to: Destination) => void
  onRemoveTeam: (index: number) => void
}) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // 길게 눌러야 끌려서, 짧게 밀어 스크롤할 때는 카드가 따라가지 않는다.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor)
  )
  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    if (!event.over) return
    onMove(String(event.active.id), parseColumnId(String(event.over.id)))
  }
  const activeName = activeId ? nameOf(activeId) : undefined

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(event) => setActiveId(String(event.active.id))}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Column id={POOL} title="미배정" count={pool.length} testId="pool">
          {pool.length === 0 ? (
            <p className="text-sm text-muted-foreground">미배정 학생이 없어요.</p>
          ) : (
            pool.map((id) => renderCard(id, POOL))
          )}
        </Column>

        {teams.map((team, index) => (
          <Column
            key={index}
            id={columnId(index)}
            title={teamTitle(index)}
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
                  onClick={() => onRemoveTeam(index)}
                >
                  빈 팀 지우기
                </Button>
              </div>
            ) : (
              team.map((id) => renderCard(id, index))
            )}
          </Column>
        ))}
      </div>

      <DragOverlay>
        {activeName ? (
          <span className="inline-flex min-h-11 items-center rounded-md border bg-background px-3 text-sm shadow-lg">
            {activeName}
          </span>
        ) : null}
      </DragOverlay>
    </DndContext>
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

export function StudentCard({
  id,
  name,
  dimmed,
  children,
  destinations,
  current,
  onMove,
  onRemove,
}: {
  id: string
  name: string
  dimmed?: boolean
  // 이름 뒤에 붙는 표시(새로 들어옴, 연결 끊김 등)
  children?: React.ReactNode
  destinations: { value: Destination; label: string }[]
  current: Destination
  onMove: (to: Destination) => void
  onRemove?: () => void
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id })

  return (
    <div className="flex items-center gap-1">
      <div
        ref={setNodeRef}
        {...listeners}
        {...attributes}
        className={cn(
          "inline-flex min-h-11 cursor-grab touch-manipulation items-center gap-2 rounded-md border bg-background px-3 text-sm select-none",
          dimmed && "text-muted-foreground opacity-60",
          isDragging && "opacity-30"
        )}
      >
        <span>{name}</span>
        {children}
      </div>
      {onRemove && (
        <button
          type="button"
          aria-label={`${name} 지우기`}
          onClick={onRemove}
          className="inline-flex size-11 items-center justify-center rounded-md border text-sm text-muted-foreground hover:bg-muted"
        >
          ×
        </button>
      )}
      {/* 끌기가 불편한 화면을 위한 대체 조작. 큰 화면에서는 숨긴다. */}
      <select
        aria-label={`${name} 옮기기`}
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
