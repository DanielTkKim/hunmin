import { describe, expect, test } from "vitest"

import { firstInvalidName, parseNames } from "@/lib/manual-students"

describe("parseNames", () => {
  test("쉼표와 줄바꿈으로 나누고 공백을 정리한다", () => {
    expect(parseNames("민수, Anna\n  지수  \n\n")).toEqual(["민수", "Anna", "지수"])
  })

  test("입력 안에서 겹치는 이름은 한 번만 쓴다", () => {
    expect(parseNames("Anna, anna, 민수, 민수")).toEqual(["Anna", "민수"])
  })

  test("빈 입력은 빈 목록이다", () => {
    expect(parseNames(" , \n ")).toEqual([])
  })
})

describe("firstInvalidName", () => {
  test("규칙에 맞지 않는 첫 이름을 돌려준다", () => {
    expect(firstInvalidName(["민수", "<b>x</b>", "a".repeat(21)])).toBe("<b>x</b>")
  })

  test("모두 맞으면 null이다", () => {
    expect(firstInvalidName(["민수", "Anna 2"])).toBeNull()
  })
})
