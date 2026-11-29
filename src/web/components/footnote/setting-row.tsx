import type * as React from 'react'
import type { HostingEffect } from '@domain/hosting'
import { CircleAlertIcon, LockIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { SettingChange } from '@/model/settings'

// One settings row, the same on every Settings page, that says where its value is set, in one of
// four states (the settings plan, section 6.3):
// - here: an Admin changes it in this row, and the row says who changed it last;
// - file: the person who hosts the app sets it where it runs, so the row shows it read only;
// - started: a file or variable gave the first value, and an Admin's change wins over it;
// - host: it cannot work until the person who hosts the app sets something where it runs.
// The name is on the left with its variable under it in small mono, the value or the control on
// the right with where it is set under it. Under 42rem of page the value goes under the name.

export type SettingWhere =
  | { state: 'here'; changed: SettingChange | null }
  | {
      state: 'file'
      /** Set in a file or variable, the default, or nothing set at all. */
      from: 'environment' | 'default' | 'none'
      effect: HostingEffect
      /** A lock beside where it is set: left off where every row of a page is set in a file. */
      lock?: boolean
    }
  | {
      state: 'started'
      /** The value the file or variable started, said once an Admin has changed it. */
      started: string | null
      changed: SettingChange | null
      /** Puts back the started value: offered only once an Admin has changed it. */
      onUseFile?: () => void
    }
  | {
      state: 'host'
      /** What is missing where the app runs, as one sentence. */
      need: string
      /** Where an Admin reads what is set: Settings, Hosting. */
      href?: string
    }

const effectWords: Record<HostingEffect, string> = {
  restart: 'Changes after a restart.',
  build: 'Changes when the app is built again.',
  both: 'Changes after a restart and a new build.',
}

/** Who changed it last, as the History log keeps it; a change with no person was an update or a script. */
const changedWords = (changed: SettingChange) =>
  `Changed by ${changed.who ?? 'an update or a script'}, ${changed.when}.`

/** Where the value is set, in a sentence or two under it. */
function Where({ where }: { where: SettingWhere }) {
  switch (where.state) {
    case 'here':
      return (
        <>
          {where.changed ? changedWords(where.changed) : 'Default, from the install.'}
          {where.changed?.why && <span className="block">{where.changed.why}</span>}
        </>
      )
    case 'file':
      return (
        <>
          {where.lock !== false && <LockIcon aria-hidden className="mt-0.5 size-3 shrink-0" />}
          <span>
            {where.from === 'environment'
              ? 'Set in a file or variable. '
              : where.from === 'default'
                ? 'Default. '
                : ''}
            {effectWords[where.effect]}
          </span>
        </>
      )
    case 'started':
      return (
        <span>
          {where.changed
            ? `Started from a file or variable${where.started ? ` as ${where.started}` : ''}. ${changedWords(where.changed)}`
            : "Started from a file or variable. An Admin's change wins over it."}
        </span>
      )
    case 'host':
      return (
        <>
          <CircleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0 text-caution" />
          <span>
            {where.need} Ask the person who hosts this app.
            {where.href && (
              <>
                {' '}
                <a href={where.href} className="underline underline-offset-4">
                  See what is set
                </a>
              </>
            )}
          </span>
        </>
      )
  }
}

/** Rows of settings under a section's header row, a hairline between them. */
export function SettingRows({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <dl aria-label={label} className="border-t">
      {children}
    </dl>
  )
}

export function SettingRow({
  label,
  variable,
  hint,
  value,
  where,
}: {
  label: React.ReactNode
  /** The variable that sets it where the app runs, for the engineer: in small mono under the name. */
  variable?: string
  hint?: React.ReactNode
  /** The value as it reads, or the control that changes it. */
  value: React.ReactNode
  where: SettingWhere
}) {
  return (
    <div
      data-slot="setting-row"
      data-where={where.state}
      className="grid gap-x-6 gap-y-2 border-t px-4 py-3 text-sm first:border-t-0 md:px-5 @2xl/main:grid-cols-2"
    >
      <dt className="min-w-0">
        <div className="font-medium">{label}</div>
        {variable && (
          <code className="mt-0.5 block font-mono text-xs wrap-anywhere text-muted-foreground">
            {variable}
          </code>
        )}
        {hint && <div className="mt-0.5 text-pretty text-muted-foreground">{hint}</div>}
      </dt>
      <dd className="min-w-0">
        <div className="wrap-anywhere">{value}</div>
        <p
          className={cn(
            'mt-1 flex items-start gap-1.5 text-xs text-pretty text-muted-foreground',
            where.state === 'here' && 'block',
          )}
        >
          <Where where={where} />
        </p>
        {where.state === 'started' && where.changed && where.onUseFile && (
          <Button variant="outline" className="mt-2" onClick={where.onUseFile}>
            Use the file&apos;s value
          </Button>
        )}
      </dd>
    </div>
  )
}
