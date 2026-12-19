import { describe, expect, test } from "vitest"

import {
  blankCount,
  buildAnswers,
  joinWords,
  parseBulk,
  splitWords,
  toMyActivity,
  validateQuestion,
  validateSetHeader,
} from "@/lib/word-order"

describe("splitWords", () => {
  test("/로 나누고 공백을 정리하며 빈 칸은 버린다", () => {
    expect(splitWords(" 티엔 씨 / 3급 //  지각 / ")).toEqual(["티엔 씨", "3급", "지각"])
  })

  test("단어 안의 여러 공백은 하나로 줄인다", () => {
    expect(splitWords("지난   학기")).toEqual(["지난 학기"])
  })

  test("joinWords는 splitWords와 짝이다", () => {
    expect(splitWords(joinWords(["a b", "c"]))).toEqual(["a b", "c"])
  })
})

describe("parseBulk", () => {
  test("한 줄을 단어와 문법 표현으로 나눈다", () => {
    const { questions, errors } = parseBulk(
      "티엔 씨 / 3급 / 지각 / 많이 / 하다 / 요즘 / 학교 / 일찍 / 오다 | -더니"
    )
    expect(errors).toEqual([])
    expect(questions).toEqual([
      {
        words: ["티엔 씨", "3급", "지각", "많이", "하다", "요즘", "학교", "일찍", "오다"],
        grammar: "-더니",
      },
    ])
  })

  test("문법 표현 안의 /는 단어를 나누지 않는다", () => {
    const { questions } = parseBulk("다니엘 씨 / 밤새 / 졸다 | -(으)ㄴ/는지\n일하다 / 바꾸다 | -아/어 놓다")
    expect(questions[0].grammar).toBe("-(으)ㄴ/는지")
    expect(questions[0].words).toEqual(["다니엘 씨", "밤새", "졸다"])
    expect(questions[1].grammar).toBe("-아/어 놓다")
  })

  test("|가 없으면 문법 표현이 없는 문제다", () => {
    expect(parseBulk("가다 / 오다").questions[0].grammar).toBeNull()
  })

  test("줄 앞의 번호와 빈 줄은 무시한다", () => {
    const { questions } = parseBulk("1. 가다 / 오다 | -더니\n\n  2) 먹다 | -고\n")
    expect(questions.map((q) => q.words)).toEqual([["가다", "오다"], ["먹다"]])
  })

  test("윈도우 줄바꿈도 처리한다", () => {
    expect(parseBulk("가 | a\r\n나 | b").questions).toHaveLength(2)
  })

  test("규칙에 어긋난 줄은 몇 번째 줄인지 알려 주고 넣지 않는다", () => {
    const { questions, errors } = parseBulk(`가다 | -고\n | -더니\n${"가".repeat(31)} | -고`)
    expect(questions).toHaveLength(1)
    expect(errors.map((e) => e.line)).toEqual([2, 3])
  })
})

describe("validateQuestion", () => {
  test("단어가 없거나 너무 많거나 너무 길면 문제다", () => {
    expect(validateQuestion({ words: [], grammar: null })).toBe("no_words")
    expect(
      validateQuestion({ words: Array.from({ length: 21 }, () => "가"), grammar: null })
    ).toBe("too_many_words")
    expect(validateQuestion({ words: ["가".repeat(31)], grammar: null })).toBe("word_too_long")
    expect(validateQuestion({ words: ["가"], grammar: "나".repeat(51) })).toBe("grammar_too_long")
  })

  test("한도 안이면 통과한다", () => {
    expect(
      validateQuestion({ words: Array.from({ length: 20 }, () => "가".repeat(30)), grammar: "가".repeat(50) })
    ).toBeNull()
  })
})

describe("validateSetHeader", () => {
  test("이름과 문제 수를 확인한다", () => {
    expect(validateSetHeader("  ", 3)).toBe("title_empty")
    expect(validateSetHeader("a".repeat(51), 3)).toBe("title_too_long")
    expect(validateSetHeader("세트", 0)).toBe("no_questions")
    expect(validateSetHeader("세트", 31)).toBe("too_many_questions")
    expect(validateSetHeader("세트", 30)).toBeNull()
  })
})

describe("학생 화면 변환", () => {
  test("my_activity 한 줄을 바꾸고 문제를 순서대로 정렬한다", () => {
    const activity = toMyActivity([
      {
        out_run_id: "r1",
        out_status: "collecting",
        out_submitted: false,
        out_questions: [
          { id: "q2", position: 2, words: ["나"], grammar: null },
          { id: "q1", position: 1, words: ["가"], grammar: "-고" },
        ],
        out_answers: null,
      },
    ])
    expect(activity?.questions.map((q) => q.id)).toEqual(["q1", "q2"])
    expect(activity?.answers).toEqual({})
  })

  test("행이 없으면 null이다", () => {
    expect(toMyActivity([])).toBeNull()
    expect(toMyActivity(null)).toBeNull()
  })

  test("제출할 답은 모든 문제를 채우고 공백을 자른다", () => {
    const questions = [
      { id: "q1", position: 1, words: ["가"], grammar: null },
      { id: "q2", position: 2, words: ["나"], grammar: null },
    ]
    const answers = buildAnswers(questions, { q1: "  답  " })
    expect(answers).toEqual({ q1: "답", q2: "" })
    expect(blankCount(answers)).toBe(1)
  })
})
