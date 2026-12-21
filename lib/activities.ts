// 활동 메뉴의 분야 탭과 하위 활동 목록. activity-spec.md §2를 따른다.

export type ActivityTabId = "writing" | "reading" | "speaking" | "play"

export type Activity = {
  slug: string
  title: string
  description: string
}

export type ActivityTab = {
  id: ActivityTabId
  label: string
  activities: Activity[]
}

export const ACTIVITY_TABS: ActivityTab[] = [
  {
    id: "writing",
    label: "쓰기",
    activities: [
      {
        slug: "word-order",
        title: "단어 순서에 맞춰 문장 쓰기",
        description: "단어를 순서대로 이어서 한 문장을 써요",
      },
    ],
  },
  { id: "reading", label: "읽기", activities: [] },
  { id: "speaking", label: "말하기", activities: [] },
  {
    id: "play",
    label: "놀이",
    activities: [
      {
        slug: "chosung",
        title: "초성 놀이",
        description: "초성을 보고 가장 먼저 단어를 맞혀요",
      },
    ],
  },
]

export const DEFAULT_ACTIVITY_TAB: ActivityTabId = "writing"

// 주소의 tab 값을 탭으로 바꾼다. 없거나 알 수 없는 값이면 쓰기로 본다.
export const resolveActivityTab = (value: string | string[] | undefined): ActivityTab => {
  const id = Array.isArray(value) ? value[0] : value
  return (
    ACTIVITY_TABS.find((tab) => tab.id === id) ??
    ACTIVITY_TABS.find((tab) => tab.id === DEFAULT_ACTIVITY_TAB)!
  )
}

export const findActivity = (tabId: ActivityTabId, slug: string) =>
  ACTIVITY_TABS.find((tab) => tab.id === tabId)?.activities.find((a) => a.slug === slug)

export const activityHref = (tabId: ActivityTabId, slug: string) =>
  `/admin/activities/${tabId}/${slug}`
