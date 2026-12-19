"use client"

import { QRCodeSVG } from "qrcode.react"
import { useRouter } from "next/navigation"
import { useState, useSyncExternalStore } from "react"

import { ParticipantList } from "@/components/participant-list"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { buildJoinUrl, type ClassSession } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"

const noopSubscribe = () => () => {}
const getOrigin = () => window.location.origin
const getServerOrigin = () => ""

export function AdminDashboard({
  initialSession,
}: {
  initialSession: ClassSession | null
}) {
  const [session, setSession] = useState<ClassSession | null>(initialSession)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [large, setLarge] = useState(false)
  const router = useRouter()
  const origin = useSyncExternalStore(noopSubscribe, getOrigin, getServerOrigin)

  const joinUrl = session && origin ? buildJoinUrl(origin, session.join_token) : ""

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch {
      setError("잘 안 됐어요. 잠시 뒤에 다시 해 주세요.")
    } finally {
      setBusy(false)
    }
  }

  const startSession = () =>
    run(async () => {
      const supabase = createClient()
      const { data, error } = await supabase.rpc("start_class_session")
      if (error) throw error
      setSession(data as ClassSession)
      router.refresh()
    })

  const closeSession = () =>
    run(async () => {
      if (!session) return
      const supabase = createClient()
      const { error } = await supabase
        .from("class_sessions")
        .update({ status: "closed" })
        .eq("id", session.id)
      if (error) throw error
      setSession(null)
      setLarge(false)
      router.refresh()
    })

  const rotateToken = () =>
    run(async () => {
      if (!session) return
      const supabase = createClient()
      const { data, error } = await supabase.rpc("rotate_class_session_token", {
        p_session_id: session.id,
      })
      if (error) throw error
      setSession(data as ClassSession)
    })

  const copyLink = async () => {
    await navigator.clipboard.writeText(joinUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (!session) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium tracking-normal">
            수업 관리
          </CardTitle>
          <CardDescription>
            수업을 시작하면 학생이 들어올 수 있는 QR 코드가 나와요.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button onClick={startSession} disabled={busy} className="w-fit">
            {busy ? "여는 중..." : "수업 시작"}
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium tracking-normal">
            수업이 열려 있어요
          </CardTitle>
          <CardDescription>
            학생에게 이 QR 코드를 보여 주세요. 12시간이 지나면 저절로 닫혀요.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="w-fit rounded-lg border bg-white p-4">
            {joinUrl ? (
              <QRCodeSVG
                value={joinUrl}
                size={200}
                role="img"
                aria-label="학생 입장 QR 코드"
              />
            ) : (
              <div className="size-[200px]" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <p
              data-testid="join-url"
              className="rounded-md bg-muted px-3 py-2 font-mono text-sm break-all"
            >
              {joinUrl}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={copyLink} disabled={!joinUrl}>
                {copied ? "복사했어요" : "링크 복사"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setLarge(true)}>
                크게 보기
              </Button>
              <Button variant="outline" size="sm" onClick={rotateToken} disabled={busy}>
                QR 다시 만들기
              </Button>
              <Button variant="destructive" size="sm" onClick={closeSession} disabled={busy}>
                수업 종료
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              QR을 다시 만들면 이전 QR로는 들어올 수 없어요. 이미 들어온 학생은 그대로예요.
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <ParticipantList key={session.id} sessionId={session.id} />

      {large && joinUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="QR 코드 크게 보기"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-white p-6"
        >
          <QRCodeSVG
            value={joinUrl}
            style={{ width: "min(80vw, 70vh)", height: "min(80vw, 70vh)" }}
            aria-label="학생 입장 QR 코드"
            role="img"
          />
          <p className="font-mono text-sm break-all text-muted-foreground">{joinUrl}</p>
          <Button onClick={() => setLarge(false)}>닫기</Button>
        </div>
      )}
    </>
  )
}
