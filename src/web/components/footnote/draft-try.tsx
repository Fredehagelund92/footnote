import * as React from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowUpRightIcon, ListChecksIcon } from '@/components/icons'
import { DockFrame } from '@/components/dock'
import { kindIcons } from '@/components/footnote/kind-icons'
import { WordDiff } from '@/components/footnote/bits'
import { NotToldLine } from '@/components/footnote/not-told'
import { StateLine } from '@/components/footnote/state-line'
import { ResultIcon } from '@/components/obs/result'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { tryDraftQuery } from '@/api/queries'
import { toApiError } from '@/api/errors'
import { useDraft } from '@/lib/draft'
import { draftLine } from '@/lib/saved-check'
import { useDebounced } from '@/lib/mentions'
import { href } from '@/lib/router'
import { cn } from '@/lib/utils'
import { useMe } from '@/lib/workspace'
import { DRAFT_LABEL } from '@/model/ask'
import type { DraftTry, SavedTouched, TriedSide } from '@/model/draft-try'
import { plainText } from '@/lib/mentions'

// Try it in the editor (FR-108): the review's read of what agents get, on the words being written.
// What they get for the draft's own topic today, and with the draft published; how many questions
// agents asked this week would get it; and the saved questions it touches. It is what agents are
// handed, never what an agent will write from it, so it says so.

/** How long typing rests before Try it reads the words again. */
const SETTLE_MS = 500

export default function DraftTryDock() {
  return (
    <DockFrame title="Try it">
      <DraftTryBody />
    </DockFrame>
  )
}

function DraftTryBody() {
  const held = useDraft()
  // A question typed in the box, or none for the draft's own topic.
  const [asked, setAsked] = React.useState<string | null>(null)
  // What agents read first, and where it applies: without them there is nothing to ask about.
  const ready = !!held && !!plainText(held.fact.summary).trim() && held.fact.where.length > 0
  const key = held
    ? JSON.stringify({ fact: held.fact, isNew: held.isNew, ...(asked ? { question: asked } : {}) })
    : ''
  const settled = useDebounced(key, SETTLE_MS)
  const read = useQuery({
    ...tryDraftQuery(
      settled ? (JSON.parse(settled) as Parameters<typeof tryDraftQuery>[0]) : NO_DRAFT,
    ),
    enabled: ready && !!settled,
    placeholderData: keepPreviousData,
  })
  if (!ready)
    return (
      <div className="flex flex-col gap-2 px-4 py-6 @md:px-5">
        <p className="text-sm font-medium">Nothing to try yet</p>
        <p className="text-sm text-pretty text-muted-foreground">
          Write what agents should know and choose what it applies to. Try it then shows what agents
          get today, and what they would get after you publish.
        </p>
      </div>
    )
  return (
    <div className="flex flex-col gap-5 px-4 py-6 @md:px-5">
      {read.error && !read.data ? (
        <Failed error={read.error} retry={() => void read.refetch()} />
      ) : read.data ? (
        <Shown
          t={read.data}
          asked={asked}
          // Read again: the words changed since, and the last answers stay on show meanwhile.
          stale={read.isPlaceholderData || key !== settled}
          onTopic={() => setAsked(null)}
        />
      ) : (
        <Waiting />
      )}
      <AskAnother key={asked ?? ''} onAsk={setAsked} />
      <p className="text-xs text-pretty text-muted-foreground">
        This is what agents are handed. Each agent still writes its own reply from it.
      </p>
    </div>
  )
}

/** The query's input while there is no draft to read: never sent, as the query waits. */
const NO_DRAFT = { fact: {} as never, isNew: true }

function Shown({
  t,
  asked,
  stale,
  onTopic,
}: {
  t: DraftTry
  asked: string | null
  stale: boolean
  onTopic: () => void
}) {
  // The same items with the same words, in the same state: publishing changes nothing agents get.
  const words = (a: TriedSide) => JSON.stringify([a.state, a.items.map((i) => [i.id, i.summary])])
  const same = words(t.before) === words(t.after)
  return (
    <div className="flex flex-col gap-4" aria-busy={stale}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-sm text-pretty">
          {asked ? (
            <>“{t.question}”</>
          ) : (
            <>
              <span className="text-muted-foreground">Agents asking about </span>
              <span className="font-medium">{t.question}</span>
            </>
          )}
        </p>
        {asked && (
          <Button variant="link" className="h-auto p-0 text-xs" onClick={onTopic}>
            Back to its own topic
          </Button>
        )}
      </div>
      <Side label="Agents get today" a={t.before} draftId={t.draftId} />
      <Side label="After you publish" a={t.after} draftId={t.draftId} after />
      {same && <p className="text-xs text-muted-foreground">Same answer before and after.</p>}
      {t.reach !== null && (
        <p className="text-sm">
          {t.reach === 0 ? (
            'No question agents asked this week would get this yet.'
          ) : (
            <>
              <span className="font-medium">
                {t.reach} {t.reach === 1 ? 'question' : 'questions'}
              </span>{' '}
              agents asked this week would get this.
            </>
          )}
        </p>
      )}
      <Saved saved={t.saved} />
      <p role="status" className="sr-only">
        {stale ? 'Reading your latest words.' : ''}
      </p>
    </div>
  )
}

/**
 * One side: the answer line, the sentence that says what applies, and each item agents get with the
 * words they read first; the draft's own item says so. What the answer did not tell, under it.
 */
function Side({
  label,
  a,
  draftId,
  after,
}: {
  label: string
  a: TriedSide
  draftId: string
  /** With the draft published: an answer from it is the draft's, never called Checked. */
  after?: boolean
}) {
  const fromDraft = !!after && a.items.some((i) => i.id === draftId)
  return (
    <section
      aria-label={label}
      className={cn(
        'flex flex-col gap-3 rounded-frame border p-3',
        after ? 'bg-background' : 'bg-muted/30',
      )}
    >
      <div className="flex flex-col gap-2">
        <h3 className="text-xs text-muted-foreground">{label}</h3>
        <StateLine state={a.state} draft={fromDraft}>
          {fromDraft && a.state === 'grounded' ? DRAFT_LABEL : undefined}
        </StateLine>
        {a.say && <p className="text-sm text-pretty text-muted-foreground">{a.say}</p>}
      </div>
      {a.items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {a.items.map((item) => {
            const Icon = kindIcons[item.kind]
            return (
              <li key={item.id} className="flex gap-2 text-sm">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {item.title}
                    {after && item.id === draftId && (
                      <span className="font-normal text-muted-foreground"> (this draft)</span>
                    )}
                  </span>
                  <span className="leading-relaxed text-pretty">{item.summary}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {a.notTold && <NotToldLine notTold={a.notTold} />}
    </section>
  )
}

/**
 * The saved questions the draft touches, as the review's line has them: how many still answer
 * the same, and before and now for one that moves. Only owners and admins keep saved questions.
 */
function Saved({ saved }: { saved: SavedTouched[] }) {
  const me = useMe()
  const [open, setOpen] = React.useState<string | null>(null)
  if (!saved.length)
    return me.admin || me.owns.length ? (
      <p className="text-xs text-muted-foreground">No saved question answers from this.</p>
    ) : null
  const counts = {
    results: saved,
    same: saved.filter((x) => x.result === 'same').length,
    changed: saved.filter((x) => x.result === 'changed').length,
    look: saved.filter((x) => x.result === 'look').length,
  }
  return (
    <div className="flex flex-col gap-2 rounded-frame border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm">
          <ListChecksIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            <span className="font-medium">Saved questions.</span> {draftLine(counts)}
          </span>
        </p>
        <a
          href={href('/observability/quality')}
          className={cn(buttonVariants({ variant: 'ghost' }), 'text-muted-foreground')}
        >
          <ArrowUpRightIcon />
          Open in Quality
        </a>
      </div>
      {saved
        .filter((x) => x.result !== 'same')
        .map((x) => (
          <div key={x.id} className="border-t pt-2">
            <button
              type="button"
              aria-expanded={open === x.id}
              onClick={() => setOpen(open === x.id ? null : x.id)}
              className="flex w-full items-start gap-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ResultIcon result={x.result} className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{x.question}</span>
                <span className="block text-xs text-muted-foreground">{x.why}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground underline underline-offset-4">
                {open === x.id ? 'Hide' : 'Before and now'}
              </span>
            </button>
            {open === x.id && (
              <div className="mt-2 rounded-md bg-muted/40 px-3 py-2">
                <WordDiff before={x.before} after={x.now} />
              </div>
            )}
          </div>
        ))}
    </div>
  )
}

/** Another question in words, asked of the draft as agents would ask it. */
function AskAnother({ onAsk }: { onAsk: (question: string) => void }) {
  const [words, setWords] = React.useState('')
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (words.trim()) onAsk(words.trim())
      }}
    >
      <Input
        aria-label="Ask another question"
        placeholder="Ask another question"
        value={words}
        maxLength={2000}
        onChange={(e) => setWords(e.target.value)}
      />
      <Button type="submit" variant="outline" aria-disabled={!words.trim()}>
        Ask
      </Button>
    </form>
  )
}

function Waiting() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Reading what agents get"
      className="flex flex-col gap-4"
    >
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}

function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  const e = toApiError(error)
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-sm">
        {e.kind === 'invalid' ? e.message : "Couldn't read what agents get."}
      </p>
      {e.kind !== 'invalid' && (
        <>
          <p className="text-sm text-muted-foreground">{e.message}</p>
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        </>
      )}
    </div>
  )
}
