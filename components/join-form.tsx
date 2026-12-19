"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { joinErrorMessage } from "@/lib/class-session"
import {
  NICKNAME_MAX_LENGTH,
  nicknameProblemMessage,
  normalizeNickname,
  validateNickname,
} from "@/lib/nickname"
import { createClient } from "@/lib/supabase/client"

export function JoinForm({ token }: { token: string }) {
  const [nickname, setNickname] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const problem = validateNickname(nickname)
    if (problem) {
      setError(nicknameProblemMessage[problem])
      return
    }

    setIsLoading(true)
    const supabase = createClient()

    // 이미 게스트로 로그인되어 있으면 그 계정을 다시 쓴다. 없을 때만 익명 로그인을 한다.
    const { data: current } = await supabase.auth.getUser()
    if (!current.user) {
      const { error: signInError } = await supabase.auth.signInAnonymously()
      if (signInError) {
        setError(joinErrorMessage(""))
        setIsLoading(false)
        return
      }
    }

    const { error: joinError } = await supabase.rpc("join_class_session", {
      p_token: token,
      p_nickname: normalizeNickname(nickname),
    })
    if (joinError) {
      setError(joinErrorMessage(joinError.message))
      setIsLoading(false)
      return
    }

    router.push("/class")
    // 공용 헤더는 서버에서 렌더링되므로 새로 고침해야 입장 상태가 반영된다.
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium tracking-normal">
          수업에 들어가기
        </CardTitle>
        <CardDescription>수업에서 쓸 이름을 써 주세요.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate>
          <div className="flex flex-col gap-6">
            <div className="grid gap-2">
              <Label htmlFor="nickname">이름</Label>
              <Input
                id="nickname"
                autoComplete="off"
                autoFocus
                maxLength={NICKNAME_MAX_LENGTH + 10}
                placeholder="예: 민수"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "들어가는 중..." : "들어가기"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
