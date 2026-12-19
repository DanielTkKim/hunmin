import { describe, expect, test } from "vitest"

import { normalizeNickname, validateNickname } from "@/lib/nickname"

describe("normalizeNickname", () => {
  test("앞뒤 공백을 지우고 연속된 공백을 하나로 줄인다", () => {
    expect(normalizeNickname("  민수   킴  ")).toBe("민수 킴")
  })
})

describe("validateNickname", () => {
  test("한글, 영문, 숫자, 공백은 허용한다", () => {
    expect(validateNickname("민수")).toBeNull()
    expect(validateNickname("Anna 2")).toBeNull()
    expect(validateNickname("가".repeat(20))).toBeNull()
  })

  test("비어 있거나 공백뿐이면 거부한다", () => {
    expect(validateNickname("")).toBe("empty")
    expect(validateNickname("   ")).toBe("empty")
  })

  test("20자를 넘으면 거부한다", () => {
    expect(validateNickname("가".repeat(21))).toBe("too_long")
  })

  test("허용하지 않는 문자가 있으면 거부한다", () => {
    expect(validateNickname("민수!")).toBe("invalid_chars")
    expect(validateNickname("<b>민수</b>")).toBe("invalid_chars")
    expect(validateNickname("😀")).toBe("invalid_chars")
  })
})
