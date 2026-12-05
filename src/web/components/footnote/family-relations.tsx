import type * as React from 'react'
import type { Family } from '@/lib/definitions'
import { foundSaid } from '@domain/family-found'

/**
 * How a family was found and how its variants are worked out from one another (FR-142, D1, D2):
 * declared in its tool, from the calculation, or from names an owner made one family; and each
 * variant converted from another, by the column. On the family's own page, under its meaning.
 */
export function FamilyRelations({
  family,
  tool,
  action,
  note,
}: {
  family: Family
  tool: string
  /** What the person can do to the family, beside how it was found: Split. */
  action?: React.ReactNode
  /** What follows how it was found: who decides whether it is one family. */
  note?: string | null
}) {
  const found = foundSaid(family.found, tool)
  const conversions = family.conversions ?? []
  // A variant by what tells it apart, as its family lists it ("USD"), else by its name.
  const said = (name: string) =>
    family.variants.find((v) => v.name === name)?.values.join(' ') || name
  if (!found && !conversions.length && !action) return null
  return (
    <section aria-label="How it is built" className="max-w-reading text-sm">
      <dl className="flex flex-col">
        {(found || action) && (
          <Row label="Family">
            <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-1">
              <span className="min-w-40 flex-1 py-0.5">
                {found && `${found}.`}
                {note && ` ${note}`}
              </span>
              {action}
            </span>
          </Row>
        )}
        {conversions.length > 0 && (
          <Row label="Converted">
            {conversions.map((c) => (
              <span key={c.to} className="flex min-w-0 flex-wrap items-center gap-1.5 py-1">
                <span className="font-medium">{said(c.to)}</span>
                <span className="text-muted-foreground">from</span>
                <span className="font-medium">{said(c.from)}</span>
                <span className="text-muted-foreground">
                  by the column <Column name={c.by} />
                </span>
              </span>
            ))}
          </Row>
        )}
      </dl>
    </section>
  )
}

/** One row of how a family is built: its label beside the first line of what wraps. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-(--cols-lead-30) items-start gap-2 sm:grid-cols-(--cols-lead-36)">
      <dt className="pt-1.5 text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col">{children}</dd>
    </div>
  )
}

/** A column of the metric's view, by its name in the tool. */
function Column({ name }: { name: string }) {
  return (
    <code className="inline-flex min-h-6 max-w-full items-center rounded-md bg-muted px-1.5 font-mono text-xs break-all text-foreground">
      {name}
    </code>
  )
}
