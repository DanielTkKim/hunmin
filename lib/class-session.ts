export type ClassSession = {
  id: string
  teacher_id: string
  join_token: string
  status: "open" | "closed"
  expires_at: string
  created_at: string
}

export const buildJoinUrl = (origin: string, token: string) =>
  `${origin.replace(/\/+$/, "")}/join/${token}`

export const classChannelName = (sessionId: string) => `class:${sessionId}`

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
