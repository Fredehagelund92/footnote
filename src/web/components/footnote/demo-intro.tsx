import * as React from 'react'
import { signInMethodQuery } from '@/api/queries'
import { InfoIcon, XIcon } from '@/components/icons'
import { Answering, suggestionClass } from '@/components/footnote/suggestions'
import { Button } from '@/components/ui/button'
import { storageKey } from '@/lib/brand'
import { demoFirstScreen } from '@/lib/demo-profiles'
import { useQuery } from '@tanstack/react-query'

// What a visitor to the hosted demo meets first: a line saying it is a demo with invented data and
// where to start, and two questions to try on Ask. Only the demo shows either; an install with its
// own data never does.

const KEY = storageKey('demo-note-closed')

function readClosed() {
  try {
    return localStorage.getItem(KEY) === 'closed'
  } catch {
    return false
  }
}

/** Whether this install is the invented demo, as the service says on its sign-in page. */
export function useDemo() {
  return !!useQuery(signInMethodQuery()).data?.demo
}

/**
 * The demo's note under the page header, on the Inbox and on Ask: what this is, that the company
 * is invented, and where to start. Closing it is remembered in this browser, and nothing needs it.
 */
export function DemoNote({ hidden }: { hidden?: boolean }) {
  const demo = useDemo()
  const [closed, setClosed] = React.useState(readClosed)
  if (!demo || closed || hidden) return null
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(KEY, 'closed')
    } catch {
      // Storage can be blocked; the note still closes for this page.
    }
  }
  return (
    <div
      data-demo-note
      data-touch-targets
      className="shrink-0 border-b bg-muted/40 px-4 py-2 text-sm md:px-6"
    >
      <div className="mx-auto flex w-full max-w-wide items-start gap-3">
        <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 text-balance">
          {demoFirstScreen.note} <span className="font-medium">{demoFirstScreen.question}</span>
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close this note"
          className="-my-1 -mr-1 shrink-0"
          onClick={close}
        >
          <XIcon />
        </Button>
      </div>
    </div>
  )
}

/**
 * Under the badges line on Ask, on the demo: the two questions to try, one that has an answer and
 * one nobody wrote about. A click asks the question, as typing it would.
 */
export function DemoTry({ onPick }: { onPick: (q: string) => void }) {
  const demo = useDemo()
  const answering = React.use(Answering)
  if (!demo) return null
  const chips = [
    { lead: demoFirstScreen.tryFirst, question: demoFirstScreen.question },
    { lead: demoFirstScreen.trySecond, question: demoFirstScreen.second },
  ]
  return (
    <div role="group" aria-label="Questions to try" className="flex flex-wrap justify-center gap-2">
      {chips.map(({ lead, question }) => (
        <button
          key={question}
          type="button"
          aria-disabled={answering || undefined}
          onClick={() => !answering && onPick(question)}
          className={suggestionClass}
        >
          {lead} <span className="text-foreground">{question}</span>
        </button>
      ))}
    </div>
  )
}
