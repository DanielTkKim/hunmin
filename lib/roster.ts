// 수업 없이 팀 나누기의 순수 로직. 학생 목록은 DB에, 오늘의 팀과 결석은 이 상태에 둔다.

export const ROSTER_LIMIT = 100

export type RosterStudent = { id: string; name: string }

export type QuickState = { teams: string[][]; absent: string[] }

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === "string")

export const parseQuickState = (raw: string | null): QuickState => {
  const empty: QuickState = { teams: [], absent: [] }
  if (!raw) return empty
  try {
    const { teams, absent } = JSON.parse(raw) ?? {}
    if (Array.isArray(teams) && teams.every(isIdList) && isIdList(absent)) {
      return { teams, absent }
    }
  } catch {
    return empty
  }
  return empty
}

// 결석으로 표시하면 팀에서 빠진다. 결석을 풀면 미배정으로 돌아온다.
export const toggleAbsent = (state: QuickState, id: string): QuickState =>
  state.absent.includes(id)
    ? { ...state, absent: state.absent.filter((other) => other !== id) }
    : {
        teams: state.teams.map((team) => team.filter((member) => member !== id)),
        absent: [...state.absent, id],
      }

// 목록에서 지운 학생의 id가 남아 있으면 뺀다.
export const cleanQuickState = (state: QuickState, ids: readonly string[]): QuickState => {
  const known = new Set(ids)
  return {
    teams: state.teams.map((team) => team.filter((id) => known.has(id))),
    absent: state.absent.filter((id) => known.has(id)),
  }
}
