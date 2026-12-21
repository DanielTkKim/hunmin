"use client"

import { Pencil, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { parseWordList, TITLE_MAX_LENGTH } from "@/lib/chosung"
import { createClient } from "@/lib/supabase/client"

type WordSet = { id: string; title: string; words: string[] }
type Draft = { id: string | null; title: string; text: string }

const EMPTY: Draft = { id: null, title: "", text: "" }
const FAILED = "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."

export function ChosungSets() {
  const [sets, setSets] = useState<WordSet[] | null>(null)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const { data, error } = await createClient()
        .from("chosung_sets")
        .select("id, title, words")
        .order("created_at", { ascending: false })
      if (cancelled) return
      if (error) setError(FAILED)
      setSets(data ?? [])
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  if (!sets) return <p className="text-sm text-muted-foreground">불러오는 중...</p>

  const save = async () => {
    const title = draft.title.trim()
    if (!title) return setError("세트 이름을 써 주세요.")
    const parsed = parseWordList(draft.text)
    if ("error" in parsed) return setError(parsed.error)

    setBusy(true)
    setError(null)
    const table = createClient().from("chosung_sets")
    const row = { title, words: parsed.words }
    const query = draft.id ? table.update(row).eq("id", draft.id) : table.insert(row)
    const { data, error } = await query.select("id, title, words").single()
    setBusy(false)
    if (error) return setError(FAILED)
    setSets(draft.id ? sets.map((s) => (s.id === data.id ? data : s)) : [data, ...sets])
    setDraft(EMPTY)
  }

  const remove = async (id: string) => {
    setBusy(true)
    setError(null)
    const { error } = await createClient().from("chosung_sets").delete().eq("id", id)
    setBusy(false)
    setConfirmingId(null)
    if (error) return setError(FAILED)
    setSets(sets.filter((s) => s.id !== id))
    if (draft.id === id) setDraft(EMPTY)
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="세트 입력" className="flex flex-col gap-3 rounded-lg border p-4">
        <h2 className="font-heading text-base font-medium">
          {draft.id ? "세트 고치기" : "새 세트"}
        </h2>
        <div className="grid gap-2">
          <Label htmlFor="set-title">세트 이름</Label>
          <Input
            id="set-title"
            className="h-11"
            maxLength={TITLE_MAX_LENGTH}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="set-words">단어 (한 줄에 하나)</Label>
          <textarea
            id="set-words"
            rows={8}
            placeholder={"학교\n사과, 시계"}
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <p className="text-sm text-muted-foreground">
            초성이 같은 다른 단어도 정답으로 받으려면 쉼표로 이어 써 주세요.
          </p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button className="min-h-11" onClick={() => void save()} disabled={busy}>
            저장
          </Button>
          {draft.id && (
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setDraft(EMPTY)
                setError(null)
              }}
            >
              취소
            </Button>
          )}
        </div>
      </section>

      {sets.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 단어 세트가 없어요.</p>
      ) : (
        <ul className="flex max-w-md flex-col divide-y">
          {sets.map((set) => (
            <li key={set.id} className="flex flex-wrap items-center gap-1 py-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {set.title}{" "}
                <span className="text-muted-foreground">{set.words.length}개</span>
              </span>
              {confirmingId === set.id ? (
                <>
                  <span className="text-sm">지울까요? 되돌릴 수 없어요.</span>
                  <Button
                    variant="destructive"
                    className="min-h-11"
                    onClick={() => void remove(set.id)}
                    disabled={busy}
                  >
                    지우기
                  </Button>
                  <Button variant="outline" className="min-h-11" onClick={() => setConfirmingId(null)}>
                    취소
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={`${set.title} 고치기`}
                    title="고치기"
                    onClick={() => {
                      setError(null)
                      setDraft({ id: set.id, title: set.title, text: set.words.join("\n") })
                    }}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label={`${set.title} 지우기`}
                    title="지우기"
                    onClick={() => setConfirmingId(set.id)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
