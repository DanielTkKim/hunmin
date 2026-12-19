// 별명 규칙은 DB의 join_class_session()과 같다. 한쪽만 바꾸지 않는다.
export const NICKNAME_MAX_LENGTH = 20

const ALLOWED = /^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ ]+$/

export type NicknameProblem = "empty" | "too_long" | "invalid_chars"

export const normalizeNickname = (value: string) =>
  value.replace(/\s+/g, " ").trim()

export const validateNickname = (value: string): NicknameProblem | null => {
  const nickname = normalizeNickname(value)
  if (nickname.length === 0) return "empty"
  if (nickname.length > NICKNAME_MAX_LENGTH) return "too_long"
  if (!ALLOWED.test(nickname)) return "invalid_chars"
  return null
}

export const nicknameProblemMessage: Record<NicknameProblem, string> = {
  empty: "이름을 써 주세요.",
  too_long: `이름은 ${NICKNAME_MAX_LENGTH}글자까지 쓸 수 있어요.`,
  invalid_chars: "한글, 영어, 숫자만 쓸 수 있어요.",
}
