import { describe, expect, test } from "vitest"

import { activityHref, findActivity, resolveActivityTab } from "@/lib/activities"

describe("resolveActivityTab", () => {
  test("값이 없으면 쓰기다", () => {
    expect(resolveActivityTab(undefined).id).toBe("writing")
  })

  test("알 수 없는 값도 쓰기다", () => {
    expect(resolveActivityTab("dancing").id).toBe("writing")
  })

  test("읽기와 말하기를 고른다", () => {
    expect(resolveActivityTab("reading").id).toBe("reading")
    expect(resolveActivityTab("speaking").id).toBe("speaking")
  })

  test("값이 여러 개면 첫 번째를 쓴다", () => {
    expect(resolveActivityTab(["speaking", "reading"]).id).toBe("speaking")
  })
})

describe("활동 찾기", () => {
  test("쓰기의 첫 활동은 단어 순서에 맞춰 문장 쓰기다", () => {
    expect(resolveActivityTab("writing").activities[0].title).toBe("단어 순서에 맞춰 문장 쓰기")
    expect(findActivity("writing", "word-order")?.title).toBe("단어 순서에 맞춰 문장 쓰기")
  })

  test("놀이의 첫 활동은 초성 놀이다", () => {
    expect(resolveActivityTab("play").activities[0].title).toBe("초성 놀이")
    expect(activityHref("play", "chosung")).toBe("/admin/activities/play/chosung")
  })

  test("없는 활동이나 다른 탭의 활동은 undefined다", () => {
    expect(findActivity("writing", "nope")).toBeUndefined()
    expect(findActivity("reading", "word-order")).toBeUndefined()
  })

  test("주소를 만든다", () => {
    expect(activityHref("writing", "word-order")).toBe("/admin/activities/writing/word-order")
  })
})
