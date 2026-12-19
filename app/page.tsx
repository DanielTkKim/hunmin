import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24">
      <div className="flex w-full max-w-md flex-col gap-8">
        <div className="flex flex-col gap-3">
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance">
            한국어 수업
          </h1>
          <p className="text-lg text-muted-foreground">
            학생은 선생님이 보여 주는 QR 코드를 휴대폰으로 찍으세요.
          </p>
        </div>
        <Link
          href="/auth/login"
          className={buttonVariants({ size: "lg", variant: "outline" })}
        >
          선생님 로그인
        </Link>
      </div>
    </main>
  )
}
