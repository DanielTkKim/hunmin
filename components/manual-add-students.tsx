"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"
import {
  addStudentErrorMessage,
  firstInvalidName,
  parseNames,
} from "@/lib/manual-students"
import { nicknameProblemMessage, validateNickname } from "@/lib/nickname"

// 강사가 학생을 직접 넣는다. 기기가 없는 학생을 넣거나, 학생 없이 시험해 볼 때 쓴다.
// 이렇게 넣은 학생은 로그인 계정이 없고, 학생 화면은 없다.
export function ManualAddStudents({
  sessionId,
  onChanged,
}: {
  sessionId: string
  onChanged: () => void | Promise<void>
}) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const add = async () => {
    const names = parseNames(text)
    if (names.length === 0) {
      setMessage({ kind: "error", text: "추가할 이름을 써 주세요." })
      return
    }
    const bad = firstInvalidName(names)
    if (bad) {
      const problem = validateNickname(bad)
      setMessage({
        kind: "error",
        text: `"${bad}": ${problem ? nicknameProblemMessage[problem] : ""}`,
      })
      return
    }

    setBusy(true)
    setMessage(null)
    const supabase = createClient()
    const { error } = await supabase.rpc("add_manual_participants", {
      p_session_id: sessionId,
      p_nicknames: names,
    })
    setBusy(false)
    if (error) {
      setMessage({ kind: "error", text: addStudentErrorMessage(error.message) })
      return
    }
    setText("")
    setMessage({ kind: "ok", text: `${names.length}명을 추가했어요.` })
    await onChanged()
  }

  return (
    <section aria-label="학생 직접 추가" className="flex flex-col gap-4 rounded-lg border p-4">
      <div>
        <h2 className="font-heading text-base font-medium">학생 직접 추가</h2>
        <p className="text-sm text-muted-foreground">
          휴대폰이 없는 학생을 넣거나, 학생 없이 시험해 볼 때 쓰세요. 직접 추가한 학생은 늘 자리에 있는 것으로 보고, 학생 화면은 나오지 않아요.
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="manual-names">이름 (쉼표나 줄바꿈으로 나눠요)</Label>
        <textarea
          id="manual-names"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
        <Button className="min-h-11 w-fit" onClick={add} disabled={busy}>
          추가
        </Button>
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {message.text}
        </p>
      )}
    </section>
  )
}
