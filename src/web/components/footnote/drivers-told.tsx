import type { DriversTold, ToldDriver } from '@contract/answer'
import { WayMark } from '@/components/footnote/driver-way'
import { kindIcons } from '@/components/footnote/kind-icons'
import { StatusDot } from '@/components/footnote/list'
import { openDock } from '@/lib/dock'
import { cn } from '@/lib/utils'

/*
  What moves the metric an answer is about (FR-150): the published drivers its read told, drawn
  under the answer in a frame of their own, apart from its sources. Each row is one driver: which
  way, its sentence and why its owner believes it, how they know, where it holds and whether it
  needs a recheck, with the items written about its other metric for the same dates and place.
  A press opens the driver, or the item, in the side panel. All of it is the read's, by code; the
  answer never cites a driver. Only while the lab switch FOOTNOTE_LAB_DRIVERS is on.
*/

const said = (n: number) => n.toLocaleString('en-GB')

/** How its owner knows, as a label: "Part of the calculation". */
const howLabel = (how: ToldDriver['how']) => `${how[0]!.toUpperCase()}${how.slice(1)}`

export function DriversToldFrame({
  drivers,
  about,
  className,
}: {
  drivers: DriversTold
  /** The names of the metrics the answer is about: "Orders". */
  about: readonly string[]
  className?: string
}) {
  const subject = about.join(' and ') || 'it'
  const told = drivers.moved_by.length
  return (
    <section
      aria-label={`What moves ${subject}`}
      className={cn(
        'flex max-w-reading flex-col gap-3 rounded-frame border px-3.5 py-3 text-sm',
        className,
      )}
    >
      {told > 0 && (
        <Group
          heading={`What moves ${subject}`}
          rows={drivers.moved_by}
          more={drivers.more}
          lead="People wrote these drivers and an owner checked them. They say which way, never how much, and prove no cause."
        />
      )}
      {drivers.moves.length > 0 && (
        <Group
          heading={`What ${subject} moves`}
          rows={drivers.moves}
          more={told ? 0 : drivers.more}
          {...(told
            ? {}
            : {
                lead: 'People wrote these drivers and an owner checked them. They say which way, never how much, and prove no cause.',
              })}
        />
      )}
    </section>
  )
}

function Group({
  heading,
  rows,
  more,
  lead,
}: {
  heading: string
  rows: readonly ToldDriver[]
  more: number
  lead?: string
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-0.5">
        <h3 className="flex items-baseline gap-2 font-medium">
          {heading}
          <span className="font-normal text-muted-foreground tabular-nums">
            {said(rows.length + more)}
          </span>
        </h3>
        {lead && <p className="text-xs text-muted-foreground">{lead}</p>}
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <DriverLine key={row.id} row={row} />
        ))}
      </ul>
      {more > 0 && (
        <p className="text-xs text-muted-foreground">
          {said(more)} more {more === 1 ? 'applies' : 'apply'}: open the metric to see every one.
        </p>
      )}
    </div>
  )
}

function DriverLine({ row }: { row: ToldDriver }) {
  const everywhere = row.applies === 'Everywhere.'
  return (
    <li className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => openDock('context', row.id)}
        className="group/row flex w-full items-start gap-2 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {/* The sentence says which way: the arrows only draw it. */}
        <span aria-hidden className="mt-0.5 flex">
          <WayMark way={row.way} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span>
            <span className="font-medium underline-offset-4 group-hover/row:underline">
              {row.title}.
            </span>{' '}
            <span className="text-muted-foreground">{row.why}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex h-5 items-center rounded-md border px-1.5">
              {howLabel(row.how)}
            </span>
            {!everywhere && (
              <span className="inline-flex h-5 items-center rounded-md border px-1.5">
                {row.applies.replace(/\.$/, '')} only
              </span>
            )}
            {row.through && <span>Through {row.through}</span>}
            <StatusDot status={row.may_be_out_of_date ? 'Needs a recheck' : 'Live'} />
          </span>
        </span>
      </button>
      {row.written.items.length > 0 && (
        <ul className="flex flex-col gap-1 pl-8">
          {row.written.items.map((item) => {
            const Icon = kindIcons[item.kind === 'warning' ? 'issue' : 'event']
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => openDock('context', item.id)}
                  className="group/row flex w-full items-start gap-2 rounded-frame border px-3 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <span className="flex min-w-0 flex-col">
                    <span className="underline-offset-4 group-hover/row:underline">
                      {item.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Written about {row.metric}, for these dates and this place
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
          {row.written.count > row.written.items.length && (
            <li className="text-xs text-muted-foreground">
              {said(row.written.count - row.written.items.length)} more written about {row.metric}
            </li>
          )}
        </ul>
      )}
    </li>
  )
}
