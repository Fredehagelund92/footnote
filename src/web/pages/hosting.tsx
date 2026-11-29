import { useQuery } from '@tanstack/react-query'
import { hostingGroups, type HostingVariable } from '@domain/hosting'
import { LockIcon } from '@/components/icons'
import type { HostingValue } from '@/api/client'
import { hostingPageQuery } from '@/api/queries'
import { Frame, FrameSection } from '@/components/footnote/frame'
import { PublicGuideLink } from '@/components/footnote/guide-link'
import { Loadable, RowsSkeleton } from '@/components/footnote/load-state'
import { SettingRow, SettingRows, type SettingWhere } from '@/components/footnote/setting-row'

// Settings, Hosting: what the person who hosts the app set where it runs, read only, for an Admin.
// Every variable the service reads is a row in its group (domain/hosting.ts), with its value, where
// it came from and when a change takes effect. A key or a password shows only Set or Not set.

/** The value as it reads in its row. */
function Value({ value }: { value: HostingValue }) {
  if (value.secret)
    return (
      <span className={value.source === 'environment' ? '' : 'text-muted-foreground'}>
        {value.source === 'environment' ? 'Set' : 'Not set'}
      </span>
    )
  if (value.value === null) return <span className="text-muted-foreground">Not set</span>
  return <code className="font-mono text-xs">{value.value}</code>
}

/** Where a value came from: set in a file or variable, the default, or a start an Admin may change. */
function whereOf(variable: HostingVariable, value: HostingValue): SettingWhere {
  if (variable.starts && value.source === 'environment')
    return { state: 'started', started: value.value, changed: null }
  return {
    state: 'file',
    from:
      value.source === 'environment' ? 'environment' : value.value === null ? 'none' : 'default',
    effect: variable.effect ?? 'restart',
    lock: false,
  }
}

function HostingGroups({ values }: { values: readonly HostingValue[] }) {
  const byKey = new Map(values.map((v) => [v.key, v]))
  return hostingGroups.map((group) => {
    const rows = group.variables.flatMap((variable: HostingVariable) => {
      const value = byKey.get(variable.key)
      return value ? [{ variable, value }] : []
    })
    if (!rows.length) return null
    return (
      <FrameSection
        key={group.id}
        title={group.title}
        level={3}
        description={group.description}
        action={<PublicGuideLink slug={group.doc}>{group.guide}</PublicGuideLink>}
      >
        <SettingRows label={group.title}>
          {rows.map(({ variable, value }) => (
            <SettingRow
              key={variable.key}
              label={variable.name}
              variable={variable.key}
              hint={variable.hint}
              value={<Value value={value} />}
              where={whereOf(variable, value)}
            />
          ))}
        </SettingRows>
        {'note' in group && (
          <p className="border-t px-4 py-3 text-xs text-pretty text-muted-foreground md:px-5">
            {group.note}
          </p>
        )}
      </FrameSection>
    )
  })
}

export function Hosting() {
  const load = useQuery(hostingPageQuery())
  const set = load.data?.filter((v) => v.source === 'environment').length ?? 0
  return (
    <Frame>
      <FrameSection
        title="Hosting"
        description="What the person who hosts this app set where it runs. To change a value, they change it there and restart the app."
      >
        <p className="flex items-start gap-2 border-t px-4 py-3 text-sm text-muted-foreground md:px-5">
          <LockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Read only: nothing here changes in the app. A key or a password shows only whether it is
            set.
            {load.data && (
              <span className="block">
                {`${set.toLocaleString('en-GB')} of ${load.data.length.toLocaleString('en-GB')} are set where it runs. The rest are defaults.`}
              </span>
            )}
          </span>
        </p>
      </FrameSection>
      <Loadable what="Hosting" skeleton={<RowsSkeleton rows={8} tall />} query={load}>
        {load.data && <HostingGroups values={load.data} />}
      </Loadable>
    </Frame>
  )
}
