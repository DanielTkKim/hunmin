import { describe, expect, test } from "vitest"

import { getChosung, parseWordList, pointsFor, rankScores } from "@/lib/chosung"

describe("getChosung", () => {
  test.each([
    ["사과", "ㅅㄱ"],
    ["꽃", "ㄲ"],
    ["한국 음식", "ㅎㄱ ㅇㅅ"],
    ["힣가", "ㅎㄱ"],
  ])("%s의 초성은 %s다", (word, expected) => {
    expect(getChosung(word)).toBe(expected)
  })
})

describe("pointsFor", () => {
  test.each([
    [10_000, 3],
    [6_700, 3],
    [6_600, 2],
    [3_400, 2],
    [3_300, 1],
    [1, 1],
    [0, 0],
  ])("%dms 남으면 %d점이다", (remaining, points) => {
    expect(pointsFor(remaining)).toBe(points)
  })
})

describe("rankScores", () => {
  test("점수순으로 세우고 같은 점수는 같은 순위다", () => {
    const ranked = rankScores([
      { name: "다", score: 1 },
      { name: "나", score: 3 },
      { name: "가", score: 3 },
    ])

    expect(ranked.map((r) => [r.rank, r.name])).toEqual([
      [1, "가"],
      [1, "나"],
      [3, "다"],
    ])
  })
})

describe("parseWordList", () => {
  test("빈 줄은 건너뛰고 쉼표 뒤는 함께 받는 정답이다", () => {
    expect(parseWordList(" 사과 ,  시계\n\n학교")).toEqual({ words: ["사과, 시계", "학교"] })
  })

  test.each([
    ["apple", "1번째 줄: 한글만 쓸 수 있어요."],
    ["학교\nㄱㄴ", "2번째 줄: 한글만 쓸 수 있어요."],
    ["사과, 바다", "1번째 줄: 초성이 다른 단어가 섞여 있어요."],
    ["", "단어를 써 주세요."],
    ["가".repeat(21), "1번째 줄: 단어는 20글자까지예요."],
    [Array(51).fill("가").join("\n"), "단어는 50개까지예요."],
  ])("잘못된 입력(%s)을 알려 준다", (text, error) => {
    expect(parseWordList(text)).toEqual({ error })
  })
})
