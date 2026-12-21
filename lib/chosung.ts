// 초성 놀이(activity-play-spec.md)의 순수 로직. 초성 추출 규칙은 DB의 private.chosung()과 같다.

export const WORD_LIMIT = 50
export const WORD_MAX_LENGTH = 20
export const TITLE_MAX_LENGTH = 50
export const TIME_LIMIT_MS = 10_000

// 남은 시간으로 지금 맞히면 받는 점수를 정한다. 실제 점수는 서버(private.chosung_points)가 정한다.
export const pointsFor = (remainingMs: number) => {
  const elapsed = TIME_LIMIT_MS - remainingMs
  if (elapsed >= TIME_LIMIT_MS) return 0
  if (elapsed < TIME_LIMIT_MS / 3) return 3
  return elapsed < (TIME_LIMIT_MS * 2) / 3 ? 2 : 1
}

export type PlayMode = "talk" | "type" | "buzz"
export type PlayPhase = "waiting" | "open" | "buzzed" | "revealed" | "finished"

export const PLAY_MODES: { id: PlayMode; label: string; description: string }[] = [
  { id: "talk", label: "말로 하기", description: "학생이 말로 대답하고 선생님이 점수를 줘요" },
  { id: "type", label: "입력", description: "가장 먼저 입력해서 맞힌 학생이 1점을 얻어요" },
  { id: "buzz", label: "버튼", description: "가장 먼저 버튼을 누른 학생이 말로 대답해요" },
]

const INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
const HANGUL_WORD = /^[가-힣]+( [가-힣]+)*$/

export const getChosung = (word: string) =>
  Array.from(word, (char) => {
    const offset = char.charCodeAt(0) - 0xac00
    return offset >= 0 && offset <= 11171 ? INITIALS[Math.floor(offset / 588)] : char
  }).join("")

// 한 줄이 한 문제다. 쉼표 뒤는 함께 받는 정답이다.
export const parseAnswers = (line: string) =>
  line
    .split(",")
    .map((word) => word.replace(/\s+/g, " ").trim())
    .filter(Boolean)

// 일괄 입력을 문제 목록으로 바꾼다. 잘못된 줄이 있으면 몇 번째 줄인지 알려 준다.
export const parseWordList = (text: string): { words: string[] } | { error: string } => {
  const words: string[] = []
  for (const [index, line] of text.split("\n").entries()) {
    const answers = parseAnswers(line)
    if (answers.length === 0) continue
    const at = `${index + 1}번째 줄`
    if (answers.some((a) => !HANGUL_WORD.test(a))) return { error: `${at}: 한글만 쓸 수 있어요.` }
    if (answers.some((a) => a.length > WORD_MAX_LENGTH)) {
      return { error: `${at}: 단어는 ${WORD_MAX_LENGTH}글자까지예요.` }
    }
    const initials = new Set(answers.map((a) => getChosung(a).replaceAll(" ", "")))
    if (initials.size > 1) return { error: `${at}: 초성이 다른 단어가 섞여 있어요.` }
    words.push(answers.join(", "))
  }
  if (words.length === 0) return { error: "단어를 써 주세요." }
  if (words.length > WORD_LIMIT) return { error: `단어는 ${WORD_LIMIT}개까지예요.` }
  return { words }
}

export type PlayState = {
  runId: string
  mode: PlayMode
  phase: PlayPhase
  position: number
  total: number
  chosung: string | null
  answers: string[] | null
  winnerName: string | null
  // 이번 문제의 득점자가 받은 점수
  points: number
  remainingMs: number | null
  buzzerName: string | null
}

export type TeacherPlay = PlayState & {
  winnerId: string | null
  buzzerId: string | null
}

export type ScoreRow = { participantId: string; score: number }
export type TeamScore = { number: number; score: number }

export type MyPlay = PlayState & {
  isBuzzer: boolean
  isWinner: boolean
  excluded: boolean
  ranking: { name: string; score: number }[] | null
}

// 점수가 높은 순으로 세우고 순위를 붙인다. 점수가 같으면 같은 순위다(1, 1, 3).
export const rankScores = <T extends { name: string; score: number }>(rows: readonly T[]) => {
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ko"))
  return sorted.map((row) => ({
    ...row,
    rank: 1 + sorted.filter((other) => other.score > row.score).length,
  }))
}

export const playErrorMessage = (message: string) => {
  switch (message) {
    case "session_not_found":
      return "열려 있는 수업이 없어요."
    case "no_students":
      return "학생이 한 명 이상 있어야 시작할 수 있어요."
    case "no_logged_in_students":
      return "로그인한 학생이 없어요. 말로 하기를 골라 주세요."
    case "set_not_found":
      return "단어 세트를 찾지 못했어요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}
