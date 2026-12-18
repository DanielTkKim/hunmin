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
import { createClient } from "@/lib/supabase/client"

type Props = {
  userId: string
  email: string
  initialDisplayName: string
}

export function SettingsForm({ userId, email, initialDisplayName }: Props) {
  const [displayName, setDisplayName] = useState(initialDisplayName)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const router = useRouter()

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const supabase = createClient()
    setIsSaving(true)
    setMessage(null)
    setError(null)

    const { data, error } = await supabase
      .from("profiles")
      .update({ display_name: displayName })
      .eq("id", userId)
      .select("id")

    if (error) {
      setError(error.message)
    } else if (!data || data.length === 0) {
      setError("프로필을 저장하지 못했습니다.")
    } else {
      setMessage("저장했습니다.")
      router.refresh()
    }
    setIsSaving(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium tracking-normal">
          설정
        </CardTitle>
        <CardDescription>내 프로필을 확인하고 수정합니다.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="flex flex-col gap-6">
          <div className="grid gap-2">
            <Label htmlFor="email">이메일</Label>
            <Input id="email" type="email" value={email} readOnly disabled />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="display-name">표시 이름</Label>
            <Input
              id="display-name"
              value={displayName}
              maxLength={50}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {message && <p className="text-sm text-muted-foreground">{message}</p>}
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "저장 중..." : "저장"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
