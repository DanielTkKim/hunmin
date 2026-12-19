// '단어 순서에 맞춰 문장 쓰기'의 순수 로직. activity-write-spec.md §3을 따른다.
// 한도는 DB의 save_question_set()과 같다. 한쪽만 바꾸지 않는다.

export const LIMITS = {
  titleMax: 50,
  questionsMax: 30,
  wordsMax: 20,
  wordMax: 30,
  grammarMax: 50,
  setsPerOwner: 50,
  answerMax: 200,
} as const

export type WordOrderQuestion = {
  words: string[]
  // 문법 표현. 지정이 없는 문제는 null이다.
  grammar: string | null
}

const clean = (value: string) => value.replace(/\s+/g, " ").trim()

// 단어 칸의 글("티엔 씨 / 3급 / 오다")을 단어 목록으로 나눈다. 빈 칸은 버린다.
export const splitWords = (text: string): string[] =>
  text
    .split("/")
    .map(clean)
    .filter((word) => word.length > 0)

export const joinWords = (words: readonly string[]) => words.join(" / ")

export type QuestionProblem =
  | "no_words"
  | "too_many_words"
  | "word_too_long"
  | "grammar_too_long"

export const questionProblemMessage: Record<QuestionProblem, string> = {
  no_words: "단어를 하나 이상 써 주세요.",
  too_many_words: `단어는 ${LIMITS.wordsMax}개까지 쓸 수 있어요.`,
  word_too_long: `단어 하나는 ${LIMITS.wordMax}글자까지 쓸 수 있어요.`,
  grammar_too_long: `문법 표현은 ${LIMITS.grammarMax}글자까지 쓸 수 있어요.`,
}

export const validateQuestion = (question: WordOrderQuestion): QuestionProblem | null => {
  if (question.words.length === 0) return "no_words"
  if (question.words.length > LIMITS.wordsMax) return "too_many_words"
  if (question.words.some((word) => word.length > LIMITS.wordMax)) return "word_too_long"
  if (question.grammar !== null && question.grammar.length > LIMITS.grammarMax) {
    return "grammar_too_long"
  }
  return null
}

export type BulkError = { line: number; message: string }

// 일괄 입력: 한 줄이 한 문제이고 형식은 "단어 / 단어 | 문법 표현"이다.
// 줄의 마지막 '|' 뒤가 문법 표현이고(그 안의 '/'는 단어를 나누지 않는다), 앞이 단어들이다.
// '|'가 없으면 문법 표현이 없는 문제다. 줄 앞의 번호("1.", "2)")와 빈 줄은 무시한다.
export const parseBulk = (
  text: string
): { questions: WordOrderQuestion[]; errors: BulkError[] } => {
  const questions: WordOrderQuestion[] = []
  const errors: BulkError[] = []

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.replace(/^\s*\d+\s*[.)]\s*/, "").trim()
    if (!line) return

    const cut = line.lastIndexOf("|")
    const wordsPart = cut === -1 ? line : line.slice(0, cut)
    const grammarPart = cut === -1 ? "" : clean(line.slice(cut + 1))

    const question: WordOrderQuestion = {
      words: splitWords(wordsPart),
      grammar: grammarPart === "" ? null : grammarPart,
    }
    const problem = validateQuestion(question)
    if (problem) {
      errors.push({ line: index + 1, message: questionProblemMessage[problem] })
      return
    }
    questions.push(question)
  })

  return { questions, errors }
}

export type SetProblem =
  | "title_empty"
  | "title_too_long"
  | "no_questions"
  | "too_many_questions"

export const setProblemMessage: Record<SetProblem, string> = {
  title_empty: "세트 이름을 써 주세요.",
  title_too_long: `세트 이름은 ${LIMITS.titleMax}글자까지 쓸 수 있어요.`,
  no_questions: "문제를 하나 이상 넣어 주세요.",
  too_many_questions: `문제는 ${LIMITS.questionsMax}개까지 넣을 수 있어요.`,
}

export const validateSetHeader = (title: string, questionCount: number): SetProblem | null => {
  const name = clean(title)
  if (name.length === 0) return "title_empty"
  if (name.length > LIMITS.titleMax) return "title_too_long"
  if (questionCount === 0) return "no_questions"
  if (questionCount > LIMITS.questionsMax) return "too_many_questions"
  return null
}

export const normalizeTitle = clean

// save_question_set()이 raise exception으로 보내는 메시지를 강사에게 보여 줄 문구로 바꾼다.
export const saveSetErrorMessage = (message: string) => {
  switch (message) {
    case "invalid_set":
      return "세트 이름이나 문제가 규칙에 맞지 않아요. 입력한 내용을 확인해 주세요."
    case "too_many_sets":
      return `문제 세트는 ${LIMITS.setsPerOwner}개까지 만들 수 있어요. 안 쓰는 세트를 지워 주세요.`
    case "set_not_found":
      return "세트를 찾을 수 없어요. 이미 지워졌을 수 있어요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}

// start_word_order_run()과 결과 함수들이 보내는 메시지.
export const runErrorMessage = (message: string) => {
  switch (message) {
    case "session_not_found":
      return "열려 있는 수업이 없어요. 수업 관리에서 수업을 먼저 시작해 주세요."
    case "set_not_found":
      return "세트를 찾을 수 없어요."
    case "empty_set":
      return "문제가 없는 세트는 시작할 수 없어요."
    case "run_closed":
      return "이미 결과를 열었어요."
    case "not_revealed":
      return "아직 결과를 열지 않았어요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}

// 학생용 오류 문구
export const submitErrorMessage = (message: string) => {
  switch (message) {
    case "run_closed":
      return "선생님이 이미 결과를 열었어요. 더 이상 낼 수 없어요."
    case "invalid_answers":
      return "답이 너무 길어요. 200글자까지 쓸 수 있어요."
    default:
      return "잘 안 됐어요. 잠시 뒤에 다시 해 주세요."
  }
}

// ---- 학생 화면 ----

export type ActivityQuestion = {
  id: string
  position: number
  words: string[]
  grammar: string | null
}

// my_activity()의 한 줄. 열린 수업에 활동이 없으면 null이다.
export type MyActivity = {
  runId: string
  status: "collecting" | "revealed"
  submitted: boolean
  questions: ActivityQuestion[]
  // 자기가 쓴 답. 문제 id가 키다.
  answers: Record<string, string>
}

type MyActivityRow = {
  out_run_id: string
  out_status: MyActivity["status"]
  out_submitted: boolean
  out_questions: ActivityQuestion[] | null
  out_answers: Record<string, string> | null
}

export const toMyActivity = (rows: MyActivityRow[] | null | undefined): MyActivity | null => {
  const row = rows?.[0]
  if (!row) return null
  return {
    runId: row.out_run_id,
    status: row.out_status,
    submitted: row.out_submitted,
    questions: [...(row.out_questions ?? [])].sort((a, b) => a.position - b.position),
    answers: row.out_answers ?? {},
  }
}

// 제출 때 보낼 답. 쓰지 않은 문제는 빈 글로 보낸다. 앞뒤 공백은 지운다.
export const buildAnswers = (
  questions: readonly ActivityQuestion[],
  answers: Readonly<Record<string, string>>
): Record<string, string> =>
  Object.fromEntries(questions.map((q) => [q.id, (answers[q.id] ?? "").trim()]))

export const blankCount = (answers: Readonly<Record<string, string>>) =>
  Object.values(answers).filter((text) => text === "").length
