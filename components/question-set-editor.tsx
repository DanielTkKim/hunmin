"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"
import {
  joinWords,
  LIMITS,
  normalizeTitle,
  parseBulk,
  questionProblemMessage,
  saveSetErrorMessage,
  setProblemMessage,
  splitWords,
  validateQuestion,
  validateSetHeader,
  type BulkError,
  type WordOrderQuestion,
} from "@/lib/word-order"

type Row = { key: number; wordsText: string; grammar: string }

// 목록에서 줄을 구분하는 번호. 화면 안에서만 쓰고 저장하지 않는다.
// 서버와 브라우저가 같은 번호를 만들도록 모듈 변수가 아니라 현재 목록에서 계산한다.
const makeRow = (key: number, question?: WordOrderQuestion): Row => ({
  key,
  wordsText: question ? joinWords(question.words) : "",
  grammar: question?.grammar ?? "",
})

const nextKeyOf = (rows: readonly Row[]) => rows.reduce((max, row) => Math.max(max, row.key), -1) + 1

const rowsFrom = (questions: readonly WordOrderQuestion[], start: number): Row[] =>
  questions.map((q, i) => makeRow(start + i, q))

export function QuestionSetEditor({
  setId,
  initialTitle,
  initialQuestions,
}: {
  setId: string | null
  initialTitle: string
  initialQuestions: WordOrderQuestion[]
}) {
  const router = useRouter()

  const [title, setTitle] = useState(initialTitle)
  const [rows, setRows] = useState<Row[]>(() =>
    initialQuestions.length > 0 ? rowsFrom(initialQuestions, 0) : [makeRow(0)]
  )
  const [bulkText, setBulkText] = useState("")
  const [bulkErrors, setBulkErrors] = useState<BulkError[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const update = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))

  const move = (index: number, delta: -1 | 1) =>
    setRows((current) => {
      const target = index + delta
      if (target < 0 || target >= current.length) return current
      const next = [...current]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  const remove = (key: number) =>
    setRows((current) => (current.length > 1 ? current.filter((row) => row.key !== key) : current))

  // 일괄 입력: 맞는 줄은 문제 목록 끝에 더하고, 어긋난 줄은 몇 번째 줄인지 알려 준다.
  const importBulk = () => {
    const { questions, errors } = parseBulk(bulkText)
    setBulkErrors(errors)
    if (questions.length === 0) return
    setRows((current) => {
      // 비어 있는 첫 줄 하나만 있으면 그 자리를 채운다.
      const isBlank = current.length === 1 && current[0].wordsText.trim() === "" && current[0].grammar.trim() === ""
      const kept = isBlank ? [] : current
      return [...kept, ...rowsFrom(questions, nextKeyOf(current))]
    })
    if (errors.length === 0) setBulkText("")
  }

  const save = async () => {
    setError(null)

    const questions: WordOrderQuestion[] = rows.map((row) => {
      const grammar = row.grammar.replace(/\s+/g, " ").trim()
      return { words: splitWords(row.wordsText), grammar: grammar === "" ? null : grammar }
    })

    const header = validateSetHeader(title, questions.length)
    if (header) {
      setError(setProblemMessage[header])
      return
    }
    for (const [index, question] of questions.entries()) {
      const problem = validateQuestion(question)
      if (problem) {
        setError(`${index + 1}번 문제: ${questionProblemMessage[problem]}`)
        return
      }
    }

    setSaving(true)
    const supabase = createClient()
    const { error: rpcError } = await supabase.rpc("save_question_set", {
      p_set_id: setId,
      p_title: normalizeTitle(title),
      p_questions: questions,
    })
    setSaving(false)
    if (rpcError) {
      setError(saveSetErrorMessage(rpcError.message))
      return
    }
    router.push("/admin/activities/writing/word-order/sets")
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-2">
        <Label htmlFor="set-title">세트 이름</Label>
        <Input
          id="set-title"
          value={title}
          maxLength={LIMITS.titleMax}
          onChange={(e) => setTitle(e.target.value)}
          className="h-11 max-w-md"
        />
      </div>

      <details className="rounded-lg border">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 font-medium">
          여러 문제를 한 번에 붙여 넣기
        </summary>
        <div className="flex flex-col gap-3 p-4 pt-0">
          <p className="text-sm text-muted-foreground">
            한 줄에 한 문제를 쓰고, 단어는 <code>/</code>로 나누고, 문법 표현은 <code>|</code> 뒤에 쓰세요.
          </p>
          <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs break-all">
            티엔 씨 / 3급 / 지각 / 많이 / 하다 | -더니
          </p>
          <textarea
            aria-label="붙여 넣을 문제"
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <Button variant="outline" className="min-h-11 w-fit" onClick={importBulk}>
            문제 목록에 넣기
          </Button>
          {bulkErrors.length > 0 && (
            <ul role="alert" className="text-sm text-destructive">
              {bulkErrors.map((e) => (
                <li key={e.line}>
                  {e.line}번째 줄: {e.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>

      <section aria-label="문제 목록" className="flex flex-col gap-4">
        <h2 className="font-heading text-base font-medium">
          문제 <span className="tabular-nums">{rows.length}</span>개
        </h2>

        {rows.map((row, index) => {
          const words = splitWords(row.wordsText)
          return (
            <div key={row.key} className="flex flex-col gap-3 rounded-lg border p-4" data-testid="question-row">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{index + 1}번</span>
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    aria-label={`${index + 1}번 문제 위로`}
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    aria-label={`${index + 1}번 문제 아래로`}
                    onClick={() => move(index, 1)}
                    disabled={index === rows.length - 1}
                  >
                    ↓
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    aria-label={`${index + 1}번 문제 지우기`}
                    onClick={() => remove(row.key)}
                    disabled={rows.length === 1}
                  >
                    지우기
                  </Button>
                </div>
              </div>

              <div className="grid gap-1">
                <Label htmlFor={`words-${row.key}`}>단어 (/로 나눠요)</Label>
                <Input
                  id={`words-${row.key}`}
                  value={row.wordsText}
                  onChange={(e) => update(row.key, { wordsText: e.target.value })}
                  className="h-11"
                />
                {words.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5 pt-1" aria-label={`${index + 1}번 문제 단어 미리보기`}>
                    {words.map((word, i) => (
                      <li key={i} className="rounded-md bg-muted px-2 py-1 text-sm">
                        {word}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="grid gap-1">
                <Label htmlFor={`grammar-${row.key}`}>문법 표현 (없으면 비워 두세요)</Label>
                <Input
                  id={`grammar-${row.key}`}
                  value={row.grammar}
                  onChange={(e) => update(row.key, { grammar: e.target.value })}
                  className="h-11 max-w-md"
                />
              </div>
            </div>
          )
        })}

        <Button
          variant="outline"
          className="min-h-11 w-fit"
          onClick={() => setRows((current) => [...current, makeRow(nextKeyOf(current))])}
          disabled={rows.length >= LIMITS.questionsMax}
        >
          문제 추가
        </Button>
      </section>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t bg-background px-4 py-3 sm:-mx-6 sm:px-6">
        <Button className="min-h-11" onClick={save} disabled={saving}>
          {saving ? "저장하는 중..." : "저장"}
        </Button>
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => router.push("/admin/activities/writing/word-order/sets")}
          disabled={saving}
        >
          취소
        </Button>
      </div>
    </div>
  )
}
