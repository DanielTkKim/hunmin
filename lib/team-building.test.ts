import { describe, expect, test } from "vitest"

import {
  addTeam,
  addToAll,
  allTogether,
  moveStudent,
  POOL,
  removeTeam,
  shuffle,
  splitIntoTeams,
  teamCountForSize,
  teamSizes,
  unassignedIds,
  validateDraft,
} from "@/lib/team-building"

const ids = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`)

describe("teamSizes", () => {
  test("남는 인원은 앞 팀부터 1명씩 더 받는다", () => {
    expect(teamSizes(10, 3)).toEqual([4, 3, 3])
    expect(teamSizes(11, 4)).toEqual([3, 3, 3, 2])
  })

  test("나누어떨어지면 모든 팀이 같다", () => {
    expect(teamSizes(12, 4)).toEqual([3, 3, 3, 3])
  })

  test("팀 수가 학생 수와 같으면 1명씩, 1팀이면 전원이다", () => {
    expect(teamSizes(5, 5)).toEqual([1, 1, 1, 1, 1])
    expect(teamSizes(5, 1)).toEqual([5])
  })

  test("팀 수가 범위를 벗어나거나 정수가 아니면 null이다", () => {
    expect(teamSizes(5, 0)).toBeNull()
    expect(teamSizes(5, 6)).toBeNull()
    expect(teamSizes(5, 2.5)).toBeNull()
    expect(teamSizes(0, 1)).toBeNull()
  })
})

describe("teamCountForSize", () => {
  test("올림해서 팀 수를 정하고 인원은 고르게 나뉜다", () => {
    expect(teamCountForSize(14, 4)).toBe(4)
    expect(teamSizes(14, 4)).toEqual([4, 4, 3, 3])
  })

  test("나누어떨어지면 그대로다", () => {
    expect(teamCountForSize(12, 3)).toBe(4)
  })

  test("팀당 인원이 전체 인원이면 1팀이다", () => {
    expect(teamCountForSize(5, 5)).toBe(1)
  })

  test("범위를 벗어나거나 정수가 아니면 null이다", () => {
    expect(teamCountForSize(5, 0)).toBeNull()
    expect(teamCountForSize(5, 6)).toBeNull()
    expect(teamCountForSize(5, 1.5)).toBeNull()
    expect(teamCountForSize(0, 1)).toBeNull()
  })
})

describe("shuffle", () => {
  test("원본을 바꾸지 않고 같은 원소를 가진 새 배열을 돌려준다", () => {
    const source = ids(8)
    const result = shuffle(source)
    expect(source).toEqual(ids(8))
    expect([...result].sort()).toEqual([...source].sort())
  })

  test("난수열이 정해지면 결과가 정해진다", () => {
    const zeros = () => 0
    expect(shuffle(["a", "b", "c"], zeros)).toEqual(["b", "c", "a"])
  })
})

describe("splitIntoTeams", () => {
  test("10명을 3팀으로 나누면 4·3·3이고 모두 한 번씩만 들어간다", () => {
    const teams = splitIntoTeams(ids(10), 3)!
    expect(teams.map((t) => t.length)).toEqual([4, 3, 3])
    expect(teams.flat().sort()).toEqual(ids(10).sort())
  })

  test("범위를 벗어난 팀 수는 null이다", () => {
    expect(splitIntoTeams(ids(3), 4)).toBeNull()
  })
})

describe("moveStudent", () => {
  test("다른 팀으로 옮기면 원래 팀에서 빠지고 새 팀 끝에 들어간다", () => {
    const draft = { kind: "teams" as const, teams: [["a", "b"], ["c"]] }
    expect(moveStudent(draft, "a", 1).teams).toEqual([["b"], ["c", "a"]])
  })

  test("미배정으로 옮길 수 있다", () => {
    const draft = { kind: "teams" as const, teams: [["a", "b"], ["c"]] }
    expect(moveStudent(draft, "c", POOL).teams).toEqual([["a", "b"], []])
  })

  test("미배정에서 팀으로 옮길 수 있다", () => {
    const draft = { kind: "teams" as const, teams: [["a"], []] }
    expect(moveStudent(draft, "z", 1).teams).toEqual([["a"], ["z"]])
  })

  test("같은 팀으로 옮기면 그대로다", () => {
    const draft = { kind: "teams" as const, teams: [["a", "b"]] }
    expect(moveStudent(draft, "a", 0)).toEqual(draft)
  })

  test("없는 팀으로는 옮기지 않는다", () => {
    const draft = { kind: "teams" as const, teams: [["a"]] }
    expect(moveStudent(draft, "a", 3)).toEqual(draft)
  })

  test("전체 활동에서 미배정으로 빼면 팀 구성으로 바뀐다", () => {
    const draft = allTogether(["a", "b"])
    const next = moveStudent(draft, "a", POOL)
    expect(next.kind).toBe("teams")
    expect(next.teams).toEqual([["b"]])
  })

  test("전체 활동에 학생을 끌어 넣으면 전체 활동으로 남는다", () => {
    const draft = allTogether(["a"])
    const next = moveStudent(draft, "z", 0)
    expect(next.kind).toBe("all")
    expect(next.teams).toEqual([["a", "z"]])
  })
})

describe("팀 추가와 삭제", () => {
  test("팀을 추가하면 빈 팀이 끝에 생기고 구성은 팀 방식이 된다", () => {
    const next = addTeam(allTogether(["a"]))
    expect(next.kind).toBe("teams")
    expect(next.teams).toEqual([["a"], []])
  })

  test("빈 팀만 지울 수 있다", () => {
    const draft = { kind: "teams" as const, teams: [["a"], [], ["b"]] }
    expect(removeTeam(draft, 1).teams).toEqual([["a"], ["b"]])
    expect(removeTeam(draft, 0)).toEqual(draft)
  })
})

describe("addToAll", () => {
  test("전체 활동에 새 학생을 한꺼번에 더한다", () => {
    expect(addToAll(allTogether(["a"]), ["b", "c"]).teams).toEqual([
      ["a", "b", "c"],
    ])
  })

  test("이미 들어 있는 학생은 다시 더하지 않는다", () => {
    expect(addToAll(allTogether(["a"]), ["a", "b"]).teams).toEqual([["a", "b"]])
  })
})

describe("unassignedIds", () => {
  test("후보 중 어느 팀에도 없는 학생만 돌려준다", () => {
    const draft = { kind: "teams" as const, teams: [["a"], ["c"]] }
    expect(unassignedIds(draft, ["a", "b", "c", "d"])).toEqual(["b", "d"])
  })
})

describe("validateDraft", () => {
  test("팀이 하나도 없으면 no_teams다", () => {
    expect(validateDraft({ kind: "teams", teams: [] })).toBe("no_teams")
  })

  test("빈 팀이 있으면 empty_team이다", () => {
    expect(validateDraft({ kind: "teams", teams: [["a"], []] })).toBe(
      "empty_team"
    )
  })

  test("모든 팀에 학생이 있으면 통과한다", () => {
    expect(validateDraft({ kind: "teams", teams: [["a"], ["b"]] })).toBeNull()
    expect(validateDraft(allTogether(["a"]))).toBeNull()
  })
})
