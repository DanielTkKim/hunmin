import Link from "next/link"

import { requireAdmin } from "@/lib/admin-guard"
import { ACTIVITY_TABS, activityHref, resolveActivityTab } from "@/lib/activities"
import { cn } from "@/lib/utils"

export default async function ActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await requireAdmin()
  const current = resolveActivityTab((await searchParams).tab)

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <h1 className="font-heading text-xl font-semibold">활동</h1>

      {/* 탭은 주소(?tab=)로 기억해서, 새로고침하거나 뒤로 가도 보던 탭이 남는다. */}
      <nav aria-label="활동 분야" className="flex gap-1 border-b">
        {ACTIVITY_TABS.map((tab) => {
          const active = tab.id === current.id
          return (
            <Link
              key={tab.id}
              href={`/admin/activities?tab=${tab.id}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px flex min-h-11 items-center border-b-2 px-4 text-sm font-medium",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>

      {current.activities.length === 0 ? (
        <p className="text-sm text-muted-foreground">준비하고 있어요.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {current.activities.map((activity) => (
            <li key={activity.slug}>
              <Link
                href={activityHref(current.id, activity.slug)}
                className="flex min-h-11 flex-col gap-1 rounded-lg border p-4 hover:bg-muted/60"
              >
                <span className="font-medium">{activity.title}</span>
                <span className="text-sm text-muted-foreground">{activity.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
