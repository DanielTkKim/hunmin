import Link from "next/link"
import { notFound } from "next/navigation"

import { buttonVariants } from "@/components/ui/button"
import { requireAdmin } from "@/lib/admin-guard"
import { ACTIVITY_TABS, findActivity, type ActivityTabId } from "@/lib/activities"

export default async function ActivityPage({
  params,
}: {
  params: Promise<{ tab: string; slug: string }>
}) {
  await requireAdmin()
  const { tab, slug } = await params

  const tabInfo = ACTIVITY_TABS.find((t) => t.id === tab)
  const activity = tabInfo ? findActivity(tabInfo.id as ActivityTabId, slug) : undefined
  if (!tabInfo || !activity) notFound()

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · {tabInfo.label}</p>
        <h1 className="font-heading text-xl font-semibold">{activity.title}</h1>
      </div>

      {/* 활동 내용은 다음 스펙에서 채운다. 지금은 화면 자리만 있다. */}
      <p className="text-muted-foreground">준비하고 있어요.</p>

      <Link
        href={`/admin/activities?tab=${tabInfo.id}`}
        className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit" })}
      >
        활동 목록으로
      </Link>
    </main>
  )
}
