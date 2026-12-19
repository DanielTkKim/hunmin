"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

type Item = { href: string; label: string; locked?: boolean }

// 넓은 화면에서는 왼쪽 메뉴 바, 좁은 화면(휴대폰)에서는 위쪽 가로 탭이 된다.
export function AdminNav({ teamBuildingReady }: { teamBuildingReady: boolean }) {
  const pathname = usePathname()

  const items: Item[] = [
    { href: "/admin/class", label: "수업 관리" },
    { href: "/admin/team-building", label: "팀 빌딩", locked: !teamBuildingReady },
    { href: "/admin/activities", label: "활동" },
  ]

  return (
    <nav
      aria-label="강사 메뉴"
      className="flex shrink-0 gap-1 border-b px-4 py-2 md:w-52 md:flex-col md:border-r md:border-b-0 md:px-3 md:py-6"
    >
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
        const base =
          "flex min-h-11 flex-1 flex-col justify-center rounded-md px-3 text-sm font-medium md:flex-none"

        if (item.locked) {
          return (
            <span
              key={item.href}
              aria-disabled="true"
              className={cn(base, "cursor-not-allowed text-muted-foreground/60")}
            >
              {item.label}
              <span className="text-xs font-normal">입장 완료 뒤에 열려요</span>
            </span>
          )
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              base,
              active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60"
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
