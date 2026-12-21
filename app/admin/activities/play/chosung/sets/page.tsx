import Link from "next/link"

import { ChosungSets } from "@/components/chosung-sets"
import { buttonVariants } from "@/components/ui/button"
import { requireAdmin } from "@/lib/admin-guard"

export default async function ChosungSetsPage() {
  await requireAdmin()

  return (
    <main className="flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">활동 · 놀이 · 초성 놀이</p>
        <h1 className="font-heading text-xl font-semibold">단어 세트</h1>
      </div>

      <ChosungSets />

      <Link
        href="/admin/activities/play/chosung"
        className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit" })}
      >
        초성 놀이로
      </Link>
    </main>
  )
}
