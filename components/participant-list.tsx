import { isPresent, type Participant } from "@/lib/class-session"

// 접속 중인 학생 수와 별명을 보여 준다. 데이터는 useClassChannel()이 가져온다.
export function ParticipantList({
  participants,
  onlineIds,
  connected,
}: {
  participants: Participant[]
  onlineIds: Set<string>
  connected: boolean
}) {
  const online = participants.filter((p) => isPresent(p, onlineIds))

  return (
    <section aria-labelledby="participants-title" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h2 id="participants-title" className="font-heading text-lg font-medium">
          지금 들어와 있는 학생{" "}
          <span data-testid="online-count" className="tabular-nums">
            {online.length}
          </span>
          명
        </h2>
        {!connected && (
          <span className="text-sm text-muted-foreground">연결하는 중...</span>
        )}
      </div>

      {online.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 들어온 학생이 없어요.</p>
      ) : (
        <ul data-testid="online-list" className="flex flex-wrap gap-2">
          {online.map((p) => (
            <li key={p.id} className="rounded-md bg-muted px-3 py-1.5 text-sm">
              {p.nickname}
              {p.added_by_teacher && (
                <span className="ml-1.5 text-xs text-muted-foreground">직접 추가</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
