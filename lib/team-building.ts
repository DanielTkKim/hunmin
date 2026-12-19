// 팀 빌딩의 순수 로직. 화면과 DB를 모르고, 학생은 참가자 id 문자열로만 다룬다.

export type DraftKind = "all" | "teams"

export type Draft = {
  // all: 전체 활동(팀 하나가 전체를 뜻한다), teams: 팀으로 나눈 구성
  kind: DraftKind
  teams: string[][]
}

export const POOL = "pool" as const
export type Destination = typeof POOL | number

// 학생 total명을 teamCount팀으로 나눌 때 팀별 인원.
// 남는 인원은 앞 팀부터 1명씩 더 받는다. 팀 수가 범위를 벗어나면 null이다.
export const teamSizes = (total: number, teamCount: number): number[] | null => {
  if (!Number.isInteger(total) || !Number.isInteger(teamCount)) return null
  if (total < 1 || teamCount < 1 || teamCount > total) return null
  const base = Math.floor(total / teamCount)
  const extra = total % teamCount
  return Array.from({ length: teamCount }, (_, i) => base + (i < extra ? 1 : 0))
}

// 팀당 인원을 기준으로 팀 수를 정한다. 14명을 4명씩이면 4팀이고, 인원은 teamSizes로 고르게 나뉜다(4·4·3·3).
// 팀당 인원이 범위(1부터 전체 인원)를 벗어나면 null이다.
export const teamCountForSize = (total: number, size: number): number | null => {
  if (!Number.isInteger(total) || !Number.isInteger(size)) return null
  if (total < 1 || size < 1 || size > total) return null
  return Math.ceil(total / size)
}

// Fisher-Yates. 원본은 바꾸지 않는다. random은 테스트에서 정해진 값을 넣으려고 받는다.
export const shuffle = <T>(items: readonly T[], random: () => number = Math.random): T[] => {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export const splitIntoTeams = (
  ids: readonly string[],
  teamCount: number,
  random: () => number = Math.random
): string[][] | null => {
  const sizes = teamSizes(ids.length, teamCount)
  if (!sizes) return null
  const shuffled = shuffle(ids, random)
  let cursor = 0
  return sizes.map((size) => {
    const team = shuffled.slice(cursor, cursor + size)
    cursor += size
    return team
  })
}

export const allTogether = (ids: readonly string[]): Draft => ({
  kind: "all",
  teams: [[...ids]],
})

const without = (teams: string[][], id: string) =>
  teams.map((team) => team.filter((member) => member !== id))

// 학생 한 명을 미배정이나 어느 팀으로 옮긴다. 없는 팀이면 아무것도 바꾸지 않는다.
// 전체 활동에서 학생을 빼면 팀 구성으로 바뀌고, 전체 활동에 끌어 넣으면 전체 활동으로 남는다.
export const moveStudent = (draft: Draft, id: string, to: Destination): Draft => {
  if (to !== POOL && (to < 0 || to >= draft.teams.length)) return draft
  if (to !== POOL && draft.teams[to].includes(id)) return draft

  const teams = without(draft.teams, id)
  if (to !== POOL) teams[to] = [...teams[to], id]

  const stillAll = draft.kind === "all" && to === 0
  return { kind: stillAll ? "all" : "teams", teams }
}

export const addTeam = (draft: Draft): Draft => ({
  kind: "teams",
  teams: [...draft.teams, []],
})

// 빈 팀만 지울 수 있다. 팀 번호는 순서대로 다시 매겨지므로 따로 처리할 것이 없다.
export const removeTeam = (draft: Draft, index: number): Draft => {
  if (index < 0 || index >= draft.teams.length) return draft
  if (draft.teams[index].length > 0) return draft
  return { kind: "teams", teams: draft.teams.filter((_, i) => i !== index) }
}

export const addToAll = (draft: Draft, ids: readonly string[]): Draft => {
  const present = new Set(draft.teams.flat())
  const added = ids.filter((id) => !present.has(id))
  const [first = [], ...rest] = draft.teams
  return { kind: "all", teams: [[...first, ...added], ...rest] }
}

export const unassignedIds = (draft: Draft, candidateIds: readonly string[]): string[] => {
  const assigned = new Set(draft.teams.flat())
  return candidateIds.filter((id) => !assigned.has(id))
}

export type DraftProblem = "no_teams" | "empty_team"

export const validateDraft = (draft: Draft): DraftProblem | null => {
  if (draft.teams.length === 0) return "no_teams"
  if (draft.teams.some((team) => team.length === 0)) return "empty_team"
  return null
}
