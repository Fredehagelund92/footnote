/**
 * The line under When for a text that speaks of a time before its dates start. It is a status, so a
 * screen reader says it when it comes.
 */
export function DateHintLine({ words }: { words: string | null }) {
  return (
    <p role="status" className="text-xs text-muted-foreground">
      {words}
    </p>
  )
}
