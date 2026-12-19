// 문제의 단어 나열과 문법 표현. 강사 결과 화면과 학생 문제 화면이 함께 쓴다.
export function WordOrderPrompt({
  words,
  grammar,
}: {
  words: readonly string[]
  grammar: string | null
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base leading-relaxed break-words">
        {words.map((word, index) => (
          <span key={index}>
            {index > 0 && <span className="px-1.5 text-muted-foreground">/</span>}
            {word}
          </span>
        ))}
      </p>
      {grammar && (
        <p>
          <span
            data-testid="grammar-badge"
            className="inline-block rounded-md bg-sky-100 px-2 py-0.5 text-sm font-medium text-sky-900 dark:bg-sky-900/40 dark:text-sky-100"
          >
            {grammar}
          </span>
        </p>
      )}
    </div>
  )
}
