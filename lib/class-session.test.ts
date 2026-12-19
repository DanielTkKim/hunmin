import { describe, expect, test } from "vitest"

import { buildJoinUrl, joinErrorMessage } from "@/lib/class-session"

describe("buildJoinUrl", () => {
  test("주소 끝의 슬래시를 정리하고 토큰을 붙인다", () => {
    expect(buildJoinUrl("http://192.168.0.5:3000/", "abc123")).toBe(
      "http://192.168.0.5:3000/join/abc123"
    )
  })
})

describe("joinErrorMessage", () => {
  test("알려진 오류는 쉬운 한국어로 바꾼다", () => {
    expect(joinErrorMessage("nickname_taken")).toBe(
      "이미 쓰고 있는 이름이에요. 다른 이름을 써 주세요."
    )
    expect(joinErrorMessage("session_closed")).toContain("수업이 끝났어요")
    expect(joinErrorMessage("invalid_nickname")).toContain("한글")
  })

  test("모르는 오류는 다시 해 보라는 안내로 바꾼다", () => {
    expect(joinErrorMessage("boom")).toBe(
      "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
    )
  })
})
