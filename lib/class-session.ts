export type ClassSession = {
  id: string
  teacher_id: string
  join_token: string
  status: "open" | "closed"
  expires_at: string
  created_at: string
  // null이면 입장 중, 값이 있으면 팀 빌딩 단계다.
  team_building_started_at: string | null
}

export type Participant = {
  id: string
  // 강사가 직접 추가한 학생은 로그인 계정이 없어 null이다.
  user_id: string | null
  nickname: string
  joined_at: string
  added_by_teacher: boolean
}

// 직접 추가한 학생은 기기가 없으니 늘 자리에 있는 것으로 본다.
export const isPresent = (p: Participant, onlineIds: ReadonlySet<string>) =>
  p.user_id === null || onlineIds.has(p.user_id)

export const buildJoinUrl = (origin: string, token: string) =>
  `${origin.replace(/\/+$/, "")}/join/${token}`

export const classChannelName = (sessionId: string) => `class:${sessionId}`

// 강사가 팀 구성을 완료하면 이 이벤트를 보낸다. 내용은 싣지 않고, 학생 화면이 my_team()을 다시 부른다.
export const TEAM_CHANGED_EVENT = "team_changed"

// 강사가 수업을 끝내면 이 이벤트를 보낸다. 학생 화면이 "수업이 끝났어요"로 바뀐다.
// 수업을 끝내면 참가자 기록이 지워지므로, 학생 화면은 다시 불러와서는 알 수 없다.
export const CLASS_ENDED_EVENT = "class_ended"

// 강사가 활동을 시작하거나 결과를 열면 보낸다. 학생 화면이 my_activity()를 다시 부른다.
export const ACTIVITY_CHANGED_EVENT = "activity_changed"

// 학생이 제출하거나 취소하면 보낸다. 강사 화면이 run_progress()를 다시 부른다.
// 누구나 보낼 수 있지만 다시 불러오라는 알림일 뿐이라 내용을 속일 수 없다.
export const SUBMISSION_CHANGED_EVENT = "submission_changed"

// join_class_session()이 raise exception으로 보내는 메시지를 학생에게 보여 줄 문구로 바꾼다.
export const joinErrorMessage = (message: string) => {
  switch (message) {
    case "nickname_taken":
      return "이미 쓰고 있는 이름이에요. 다른 이름을 써 주세요."
    case "session_closed":
      return "수업이 끝났어요. 선생님께 새 QR을 받으세요."
    case "invalid_nickname":
      return "한글, 영어, 숫자만 쓸 수 있어요. 20글자까지 쓸 수 있어요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}

// publish_team_build()가 raise exception으로 보내는 메시지를 강사에게 보여 줄 문구로 바꾼다.
export const publishErrorMessage = (message: string) => {
  switch (message) {
    case "session_not_ready":
      return "수업이 끝났거나 아직 입장 완료를 하지 않았어요."
    case "empty_team":
      return "학생이 없는 팀이 있어요. 빈 팀을 지워 주세요."
    case "invalid_member":
    case "duplicate_member":
      return "학생 명단이 맞지 않아요. 화면을 새로 고친 뒤 다시 해 주세요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}

// my_team()의 한 줄. 열린 수업에 참가한 적이 없으면 null이다.
export type MyTeam = {
  stage: "joining" | "building" | "unassigned" | "assigned"
  mode: "all" | "teams" | null
  teamNumber: number | null
  total: number | null
  members: string[]
}

type MyTeamRow = {
  out_stage: MyTeam["stage"]
  out_mode: MyTeam["mode"]
  out_team_number: number | null
  out_total: number | null
  out_members: string[] | null
}

export const toMyTeam = (rows: MyTeamRow[] | null | undefined): MyTeam | null => {
  const row = rows?.[0]
  if (!row) return null
  return {
    stage: row.out_stage,
    mode: row.out_mode,
    teamNumber: row.out_team_number,
    total: row.out_total,
    members: row.out_members ?? [],
  }
}
