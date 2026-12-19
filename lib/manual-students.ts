import { normalizeNickname, validateNickname } from "@/lib/nickname"

// 강사가 입력한 글에서 별명을 뽑는다. 쉼표, 줄바꿈으로 나눈다.
// 같은 이름이 입력 안에서 겹치면 한 번만 쓴다(대소문자 무시).
export const parseNames = (text: string): string[] => {
  const seen = new Set<string>()
  const names: string[] = []
  for (const part of text.split(/[,\n]/)) {
    const name = normalizeNickname(part)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    names.push(name)
  }
  return names
}

export const firstInvalidName = (names: readonly string[]): string | null =>
  names.find((name) => validateNickname(name) !== null) ?? null

// add_manual_participants()가 raise exception으로 보내는 메시지를 강사에게 보여 줄 문구로 바꾼다.
export const addStudentErrorMessage = (message: string) => {
  switch (message) {
    case "nickname_taken":
      return "이미 쓰고 있는 이름이 있어요. 다른 이름으로 써 주세요."
    case "invalid_nickname":
      return "이름은 한글, 영어, 숫자만 쓸 수 있고 20글자까지예요."
    case "too_many":
      return "직접 추가한 학생이 너무 많아요. 100명까지 추가할 수 있어요."
    case "session_not_found":
      return "열려 있는 수업이 없어요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}
