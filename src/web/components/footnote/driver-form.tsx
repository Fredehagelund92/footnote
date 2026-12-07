import * as React from 'react'
import { XIcon } from '@/components/icons'
import { Command as CommandPrimitive } from 'cmdk'
import { CommandEmpty, CommandItem, CommandList } from '@/components/ui/command'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Kbd } from '@/components/ui/kbd'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TypeTile } from '@/components/footnote/definition'
import { WayMark } from '@/components/footnote/driver-way'
import { useGlossary, type Definition } from '@/lib/definitions'
import { openDock } from '@/lib/dock'
import { pickHint, shownDriver } from '@/lib/driver-tree'
import { useFacts } from '@/lib/workspace'
import type { DriverWay } from '@domain/item'

/*
  A driver's compact form (FR-150): all that Add sets and all that Edit changes. A sentence with two
  blanks, "Higher [a metric], [higher] Orders", why people believe it, and whether it is part of how
  the moved metric is calculated. The moved metric is the one whose page or panel it is written on.
  The tree's add row and the driver's panel both use it; nothing else about a driver is typed.
*/

import type { DriverFields } from '@/lib/driver-save'

/** What the moved metric does when the other is higher, as the sentence says it. */
const ways: { value: DriverWay; label: string }[] = [
  { value: 'same', label: 'higher' },
  { value: 'opposite', label: 'lower' },
  { value: 'either', label: 'either way' },
]
const wayLabel = (way: DriverWay) => ways.find((w) => w.value === way)!.label

export function DriverForm({
  label,
  to,
  initial,
  except,
  verb,
  draft,
  busy,
  onSave,
  onCancel,
}: {
  /** What the form is for, to a screen reader: "Add what moves Orders". */
  label: string
  /** The metric it moves. */
  to: Definition
  /** What a driver being changed says now; a new one starts empty, going the same way. */
  initial?: { from?: Definition; way: DriverWay; why: string; part: boolean }
  /** The driver being changed: never offered as one that says the same already. */
  except?: string
  /** The main button's words: Publish, Send to Sales or Save. */
  verb: string
  /** Offers Save as draft beside it. */
  draft?: boolean
  busy: boolean
  onSave: (fields: DriverFields, asDraft: boolean) => void
  onCancel: () => void
}) {
  const glossary = useGlossary()
  const facts = useFacts()
  const drivers = React.useMemo(() => facts.filter(shownDriver), [facts])
  const [query, setQuery] = React.useState('')
  const [from, setFrom] = React.useState<Definition | null>(initial?.from ?? null)
  const [way, setWay] = React.useState<DriverWay>(initial?.way ?? 'same')
  const [why, setWhy] = React.useState(initial?.why ?? '')
  const [part, setPart] = React.useState(initial?.part ?? false)
  const pick = React.useRef<HTMLInputElement>(null)
  const wayRef = React.useRef<HTMLButtonElement>(null)
  const whyRef = React.useRef<HTMLTextAreaElement>(null)
  const metrics = React.useMemo(
    () =>
      glossary.all.filter(
        (x) =>
          x.synced &&
          x.type === 'metric' &&
          !x.sameAs &&
          x.name.toLowerCase() !== to.name.toLowerCase(),
      ),
    [glossary, to.name],
  )
  // A new driver starts at its metric; a change, at its words.
  const changing = !!initial?.from
  React.useEffect(() => (changing ? whyRef : pick).current?.focus(), [changing])

  const ready = !!from && why.trim().length > 0 && !busy
  const save = (asDraft: boolean) => {
    if (!from || !why.trim() || busy) return
    onSave({ from, way, why: why.trim(), part }, asDraft)
  }

  return (
    <div
      role="group"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          save(false)
        } else if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          e.stopPropagation()
          onCancel()
        }
      }}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="text-muted-foreground">Higher</span>
        {from ? (
          <span className="inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-md border bg-background pr-1 pl-2">
            <TypeTile d={from} />
            <span className="truncate font-medium">{from.name}</span>
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              aria-label={`Choose another metric than ${from.name}`}
              onClick={() => {
                setFrom(null)
                requestAnimationFrame(() => pick.current?.focus())
              }}
            >
              <XIcon />
            </Button>
          </span>
        ) : (
          // cmdk's own root: the app's Command clips what it holds, and its list opens below here.
          <CommandPrimitive label="The metric that moves it" className="relative w-56 max-w-full">
            {/* A field like any other in the sentence, not a search box: no icon, no rule under it. */}
            <CommandPrimitive.Input
              ref={pick}
              value={query}
              onValueChange={setQuery}
              placeholder="A metric"
              aria-label="The metric that moves it"
              className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 py-1 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
            />
            {query.trim() && (
              <CommandList className="absolute top-8 z-overlay mt-1 max-h-72 w-72 rounded-md border bg-popover p-1 shadow-md">
                <CommandEmpty>Nothing by that name.</CommandEmpty>
                {metrics.map((m) => {
                  const hint = pickHint(m.name, to.name, drivers, except)
                  return (
                    <CommandItem
                      key={m.name}
                      value={m.name}
                      onSelect={() => {
                        // One that says so already opens, rather than being written twice.
                        if (hint.already) {
                          onCancel()
                          openDock('context', hint.already.id)
                          return
                        }
                        setFrom(m)
                        setQuery('')
                        requestAnimationFrame(() => wayRef.current?.focus())
                      }}
                    >
                      <TypeTile d={m} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{m.name}</span>
                        {(hint.already || hint.loop) && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {hint.already
                              ? `Already moves ${to.name}: opens it`
                              : `${to.name} moves it`}
                          </span>
                        )}
                      </span>
                    </CommandItem>
                  )
                })}
              </CommandList>
            )}
          </CommandPrimitive>
        )}
        <Select
          items={ways}
          value={way}
          onValueChange={(v) => v && setWay(v)}
          onOpenChangeComplete={(open) => {
            if (!open && from) whyRef.current?.focus()
          }}
        >
          <SelectTrigger ref={wayRef} aria-label={`What ${to.name} does`} className="bg-background">
            <SelectValue>
              {(v: DriverWay) => (
                <>
                  <span aria-hidden className="inline-flex">
                    <WayMark way={v} className="text-current" />
                  </span>
                  {wayLabel(v)}
                </>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {ways.map((w) => (
              <SelectItem key={w.value} value={w.value}>
                <span aria-hidden className="inline-flex">
                  <WayMark way={w.value} className="text-current" />
                </span>
                {w.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
          <TypeTile d={to} />
          <span className="truncate">{to.name}</span>
        </span>
      </div>
      {/* One sentence, which grows to fit as it wraps: Enter keeps it. */}
      <Textarea
        ref={whyRef}
        value={why}
        maxLength={280}
        onChange={(e) => setWhy(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return
          e.preventDefault()
          save(false)
        }}
        placeholder="Why people believe it, in a sentence"
        aria-label="Why people believe it"
        rows={1}
        className="min-h-9 resize-none bg-background"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="inline-flex min-w-0 items-center gap-2 text-muted-foreground">
          <Checkbox checked={part} onCheckedChange={(on) => setPart(on)} />
          Part of how it is calculated
        </label>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {draft && (
            <Button variant="outline" disabled={!ready} onClick={() => save(true)}>
              Save as draft
            </Button>
          )}
          <Button disabled={!ready} loading={busy} onClick={() => save(false)}>
            {verb}
            <Kbd aria-hidden className="max-sm:hidden">
              ⌘ Enter
            </Kbd>
          </Button>
        </span>
      </div>
    </div>
  )
}
