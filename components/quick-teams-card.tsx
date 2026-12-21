import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

// 수업 관리에서 팀 나누기(team-building-spec.md §13)로 가는 카드. 수업을 열지 않아도 쓸 수 있다.
export function QuickTeamsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-medium tracking-normal">팀만 나누기</CardTitle>
        <CardDescription>수업을 열지 않고, 미리 적어 둔 학생 목록으로 팀을 나눠요.</CardDescription>
      </CardHeader>
      <CardContent>
        <Link
          href="/admin/quick-teams"
          className={buttonVariants({ variant: "outline", className: "min-h-11" })}
        >
          팀 나누기
        </Link>
      </CardContent>
    </Card>
  )
}
