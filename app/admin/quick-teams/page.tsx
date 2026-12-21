import Link from "next/link"

import { QuickTeams } from "@/components/quick-teams"
import { buttonVariants } from "@/components/ui/button"
import { requireAdmin } from "@/lib/admin-guard"

// 수업 없이 팀 나누기(team-building-spec.md §13). 수업 세션, 학생 화면, 활동과 연동하지 않는다.
export default async function QuickTeamsPage() {
  const { userId } = await requireAdmin()

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-semibold">팀 나누기</h1>
        <p className="text-sm text-muted-foreground">
          수업을 열지 않고 팀만 나눠요. 학생 화면과 활동에는 보이지 않아요.
        </p>
      </header>

      <QuickTeams ownerId={userId} />

      <Link
        href="/admin/class"
        className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit" })}
      >
        수업 관리로 가기
      </Link>
    </main>
  )
}
