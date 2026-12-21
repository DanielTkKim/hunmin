import { describe, expect, test } from "vitest"

import { cleanQuickState, parseQuickState, toggleAbsent } from "@/lib/roster"

describe("toggleAbsent", () => {
  test("결석으로 표시하면 팀에서 빠진다", () => {
    const next = toggleAbsent({ teams: [["a", "b"], ["c"]], absent: [] }, "a")

    expect(next).toEqual({ teams: [["b"], ["c"]], absent: ["a"] })
  })

  test("다시 누르면 결석이 풀리고 팀에는 들어가지 않는다", () => {
    const next = toggleAbsent({ teams: [["b"]], absent: ["a"] }, "a")

    expect(next).toEqual({ teams: [["b"]], absent: [] })
  })
})

describe("cleanQuickState", () => {
  test("목록에서 지운 학생은 팀과 결석에서 뺀다", () => {
    const next = cleanQuickState({ teams: [["a", "x"]], absent: ["y", "b"] }, ["a", "b"])

    expect(next).toEqual({ teams: [["a"]], absent: ["b"] })
  })
})

describe("parseQuickState", () => {
  test("저장해 둔 값을 읽는다", () => {
    expect(parseQuickState('{"teams":[["a"]],"absent":["b"]}')).toEqual({
      teams: [["a"]],
      absent: ["b"],
    })
  })

  test.each([null, "", "{", '{"teams":"a","absent":[]}', '{"teams":[[1]],"absent":[]}'])(
    "망가진 값(%s)은 빈 상태로 본다",
    (raw) => {
      expect(parseQuickState(raw)).toEqual({ teams: [], absent: [] })
    }
  )
})
