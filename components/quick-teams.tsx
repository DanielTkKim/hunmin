"use client"

import { Pencil, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"

import { SplitControls, StudentCard, TeamBoard } from "@/components/team-board"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { firstInvalidName, parseNames } from "@/lib/manual-students"
import { nicknameProblemMessage, normalizeNickname, validateNickname } from "@/lib/nickname"
import {
  cleanQuickState,
  parseQuickState,
  ROSTER_LIMIT,
  toggleAbsent,
  type QuickState,
  type RosterStudent,
} from "@/lib/roster"
import { createClient } from "@/lib/supabase/client"
import {
  addTeam,
  moveStudent,
  POOL,
  removeTeam,
  splitIntoTeams,
  unassignedIds,
  type Destination,
} from "@/lib/team-building"
import { cn } from "@/lib/utils"

const FAILED = "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
// Postgres의 unique_violation
const saveErrorMessage = (code: string) =>
  code === "23505" ? "이미 목록에 있는 이름이 있어요." : FAILED

export function QuickTeams({ ownerId }: { ownerId: string }) {
  const [students, setStudents] = useState<RosterStudent[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  // 뒤로 가기로 돌아와도 최신 목록이 보이도록 브라우저에서 불러온다.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const { data, error } = await createClient()
        .from("roster_students")
        .select("id, name")
        .order("position", { ascending: true })
      if (cancelled) return
      if (error) setLoadFailed(true)
      else setStudents(data)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  if (loadFailed) {
    return (
      <p role="alert" className="text-sm text-destructive">
        학생 목록을 불러오지 못했어요. 잠시 뒤에 새로고침해 주세요.
      </p>
    )
  }
  if (!students) return <p className="text-sm text-muted-foreground">불러오는 중...</p>
  return <Board ownerId={ownerId} students={students} setStudents={setStudents} />
}

// 목록을 불러온 뒤에만 그리므로 localStorage를 처음부터 읽어도 된다.
function Board({
  ownerId,
  students,
  setStudents,
}: {
  ownerId: string
  students: RosterStudent[]
  setStudents: (students: RosterStudent[]) => void
}) {
  const storageKey = `quick-teams:${ownerId}`
  const [saved, setSaved] = useState<QuickState>(() =>
    parseQuickState(window.localStorage.getItem(storageKey))
  )
  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify(saved))
  }, [saved, storageKey])

  const byId = new Map(students.map((s) => [s.id, s]))
  const state = cleanQuickState(saved, [...byId.keys()])
  const absent = new Set(state.absent)
  const present = students.filter((s) => !absent.has(s.id)).map((s) => s.id)
  const draft = { kind: "teams" as const, teams: state.teams }
  const pool = unassignedIds(draft, present)

  const setTeams = (teams: string[][]) => setSaved({ ...state, teams })
  const move = (id: string, to: Destination) => setTeams(moveStudent(draft, id, to).teams)
  const split = (teamCount: number) => {
    const teams = splitIntoTeams(present, teamCount)
    if (teams) setTeams(teams)
  }

  const destinations = [
    { value: POOL as Destination, label: "미배정" },
    ...state.teams.map((_, i) => ({ value: i as Destination, label: `${i + 1}팀` })),
  ]

  return (
    <div className="flex flex-col gap-6">
      <RosterEditor students={students} setStudents={setStudents} />

      {students.length > 0 && (
        <>
          <section aria-label="결석" className="flex flex-col gap-3 rounded-lg border p-4">
            <div>
              <h2 className="font-heading text-base font-medium">
                출석 <span className="tabular-nums">{present.length}</span>명 · 결석{" "}
                <span className="tabular-nums">{state.absent.length}</span>명
              </h2>
              <p className="text-sm text-muted-foreground">
                결석한 학생의 이름을 누르면 팀에서 빠져요. 다시 누르면 돌아와요.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {students.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={absent.has(s.id)}
                  onClick={() => setSaved(toggleAbsent(state, s.id))}
                  className={cn(
                    "min-h-11 rounded-md border px-3 text-sm",
                    absent.has(s.id) && "bg-muted text-muted-foreground line-through"
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </section>

          <section aria-label="팀 만들기" className="flex flex-col gap-4 rounded-lg border p-4">
            <SplitControls
              total={present.length}
              emptyMessage="출석한 학생이 없어요."
              disabled={false}
              onSplit={split}
              onReshuffle={
                state.teams.length > 0 ? () => split(state.teams.length) : undefined
              }
              after={
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setTeams(addTeam(draft).teams)}
                >
                  팀 추가
                </Button>
              }
            />
          </section>

          <TeamBoard
            pool={pool}
            teams={state.teams}
            teamTitle={(index) => `${index + 1}팀`}
            nameOf={(id) => byId.get(id)?.name}
            onMove={move}
            onRemoveTeam={(index) => setTeams(removeTeam(draft, index).teams)}
            renderCard={(id, current) => (
              <StudentCard
                key={id}
                id={id}
                name={byId.get(id)?.name ?? ""}
                destinations={destinations}
                current={current}
                onMove={(to) => move(id, to)}
              />
            )}
          />
        </>
      )}
    </div>
  )
}

function RosterEditor({
  students,
  setStudents,
}: {
  students: RosterStudent[]
  setStudents: (students: RosterStudent[]) => void
}) {
  const [text, setText] = useState("")
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 목록이 비어 있으면 입력부터 하도록 펼쳐 둔다.
  const [open, setOpen] = useState(students.length === 0)

  const invalidNameMessage = (name: string) => {
    const problem = validateNickname(name)
    return problem ? `"${name}": ${nicknameProblemMessage[problem]}` : null
  }

  const add = async () => {
    const names = parseNames(text)
    if (names.length === 0) return setError("추가할 이름을 써 주세요.")
    const bad = firstInvalidName(names)
    if (bad) return setError(invalidNameMessage(bad))
    if (students.length + names.length > ROSTER_LIMIT) {
      return setError(`학생은 ${ROSTER_LIMIT}명까지 적을 수 있어요.`)
    }

    setBusy(true)
    setError(null)
    const { data, error } = await createClient()
      .from("roster_students")
      .insert(names.map((name) => ({ name })))
      .select("id, name")
    setBusy(false)
    if (error) return setError(saveErrorMessage(error.code))
    setText("")
    setStudents([...students, ...data])
  }

  const rename = async () => {
    if (!editing) return
    const name = normalizeNickname(editing.name)
    const invalid = invalidNameMessage(name)
    if (invalid) return setError(invalid)

    setBusy(true)
    setError(null)
    const { error } = await createClient()
      .from("roster_students")
      .update({ name })
      .eq("id", editing.id)
    setBusy(false)
    if (error) return setError(saveErrorMessage(error.code))
    setStudents(students.map((s) => (s.id === editing.id ? { ...s, name } : s)))
    setEditing(null)
  }

  const remove = async (id: string) => {
    setBusy(true)
    setError(null)
    const { error } = await createClient().from("roster_students").delete().eq("id", id)
    setBusy(false)
    if (error) return setError(FAILED)
    setStudents(students.filter((s) => s.id !== id))
  }

  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="rounded-lg border"
    >
      <summary className="flex min-h-11 cursor-pointer items-center px-4 font-medium">
        학생 목록 ({students.length}명)
      </summary>
      <div className="flex flex-col gap-4 p-4 pt-2">
        <div className="grid gap-2">
          <Label htmlFor="roster-names">이름 (쉼표나 줄바꿈으로 나눠요)</Label>
          <textarea
            id="roster-names"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <Button className="min-h-11 w-fit" onClick={() => void add()} disabled={busy}>
            추가
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {/* 한 줄에 한 명씩. 이름과 버튼이 멀어지지 않게 너비를 좁힌다. */}
        <ul className="flex w-full max-w-sm flex-col divide-y">
          {students.map((s) => (
            <li key={s.id} className="flex items-center gap-1 py-1">
              {editing?.id === s.id ? (
                <>
                  <Input
                    aria-label={`${s.name} 새 이름`}
                    className="h-11 flex-1"
                    autoFocus
                    value={editing.name}
                    onChange={(e) => setEditing({ id: s.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      // 한글 조합 중의 Enter는 무시한다.
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) void rename()
                      if (e.key === "Escape") setEditing(null)
                    }}
                  />
                  <Button className="min-h-11" onClick={() => void rename()} disabled={busy}>
                    저장
                  </Button>
                  <Button variant="outline" className="min-h-11" onClick={() => setEditing(null)}>
                    취소
                  </Button>
                </>
              ) : (
                <>
                  <span className="flex-1 truncate text-sm">{s.name}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={`${s.name} 고치기`}
                    title="고치기"
                    onClick={() => setEditing({ id: s.id, name: s.name })}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={`${s.name} 지우기`}
                    title="지우기"
                    onClick={() => void remove(s.id)}
                    disabled={busy}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  )
}
