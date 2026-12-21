"use client"

import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import { useRouter } from "next/navigation"
import { useState, useSyncExternalStore } from "react"

import { ManualAddStudents } from "@/components/manual-add-students"
import { ParticipantList } from "@/components/participant-list"
import { QuickTeamsCard } from "@/components/quick-teams-card"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { buildJoinUrl, isPresent, type ClassSession } from "@/lib/class-session"
import { createClient } from "@/lib/supabase/client"
import { useClassChannel } from "@/lib/use-class-channel"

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
  const router = useRouter()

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
      // 참가자 기록까지 한 번에 지우는 서버 함수다. 학생 화면 안내는 호출 전에 OpenSession이 보낸다.
      const { error } = await supabase.rpc("end_class_session", {
        p_session_id: session.id,
      })
      if (error) throw error
      setSession(null)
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

  // 입장 완료: 팀 빌딩 단계를 열고 팀 빌딩 화면으로 간다. 입장은 계속 열려 있다.
  const finishJoining = () =>
    run(async () => {
      if (!session) return
      const supabase = createClient()
      const { data, error } = await supabase.rpc("start_team_building", {
        p_session_id: session.id,
      })
      if (error) throw error
      setSession(data as ClassSession)
      router.push("/admin/team-building")
      // 왼쪽 메뉴의 팀 빌딩 잠금을 풀려면 layout을 다시 불러와야 한다.
      router.refresh()
    })

  if (!session) {
    return (
      <>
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
        <QuickTeamsCard />
      </>
    )
  }

  return (
    <OpenSession
      key={session.id}
      session={session}
      busy={busy}
      error={error}
      onRotate={rotateToken}
      onClose={closeSession}
      onFinishJoining={finishJoining}
    />
  )
}

function OpenSession({
  session,
  busy,
  error,
  onRotate,
  onClose,
  onFinishJoining,
}: {
  session: ClassSession
  busy: boolean
  error: string | null
  onRotate: () => void
  onClose: () => void
  onFinishJoining: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [large, setLarge] = useState(false)
  const origin = useSyncExternalStore(noopSubscribe, getOrigin, getServerOrigin)
  const { participants, onlineIds, connected, reload, notifyClassEnded } =
    useClassChannel(session.id)
  const [confirmingEnd, setConfirmingEnd] = useState(false)

  const endClass = async () => {
    // 끝낸 뒤에는 학생이 이 채널에 들어올 수 없으므로 먼저 알린다.
    await notifyClassEnded()
    onClose()
  }

  const joinUrl = origin ? buildJoinUrl(origin, session.join_token) : ""
  const onlineCount = participants.filter((p) => isPresent(p, onlineIds)).length
  const teamBuildingStarted = Boolean(session.team_building_started_at)

  const copyLink = async () => {
    await navigator.clipboard.writeText(joinUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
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
              <Button variant="outline" size="sm" onClick={onRotate} disabled={busy}>
                QR 다시 만들기
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setConfirmingEnd(true)}
                disabled={busy || confirmingEnd}
              >
                수업 종료
              </Button>
            </div>
            {confirmingEnd && (
              <div
                role="alertdialog"
                aria-label="수업 종료 확인"
                className="flex flex-col gap-3 rounded-md border border-destructive/40 p-3"
              >
                <p className="text-sm">
                  수업을 끝낼까요? 이번 수업에 들어온 학생 {participants.length}명의 이름과 팀 기록이 모두 지워지고, 되돌릴 수 없어요.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    className="min-h-11"
                    onClick={() => void endClass()}
                    disabled={busy}
                  >
                    끝내고 지우기
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-11"
                    onClick={() => setConfirmingEnd(false)}
                    disabled={busy}
                  >
                    취소
                  </Button>
                </div>
              </div>
            )}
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

      <QuickTeamsCard />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-medium tracking-normal">
            다음 활동: 팀 빌딩
          </CardTitle>
          <CardDescription>
            학생이 다 들어오면 입장 완료를 눌러 주세요. 그 뒤에 들어오는 학생도 팀 빌딩 화면에서 더할 수 있어요.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {teamBuildingStarted ? (
            <Link
              href="/admin/team-building"
              className={buttonVariants({ className: "w-fit" })}
            >
              팀 빌딩으로 가기
            </Link>
          ) : (
            <>
              <Button
                onClick={onFinishJoining}
                disabled={busy || onlineCount === 0}
                className="w-fit"
              >
                입장 완료
              </Button>
              {onlineCount === 0 && (
                <p className="text-sm text-muted-foreground">
                  접속한 학생이 있어야 누를 수 있어요.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <ParticipantList
        participants={participants}
        onlineIds={onlineIds}
        connected={connected}
      />

      <ManualAddStudents sessionId={session.id} onChanged={reload} />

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
