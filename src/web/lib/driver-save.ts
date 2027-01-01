import { useWrite } from '@/api/queries'
import { publishesNow } from '@/lib/bulk'
import type { Definition } from '@/lib/definitions'
import { openDock } from '@/lib/dock'
import { withCheckDates } from '@/lib/publish-lines'
import { toast } from '@/lib/toast'
import { today } from '@/lib/today'
import { useDomains, useMe } from '@/lib/workspace'
import { dateLabel } from '@/model/validity'
import type { Fact } from '@/model/items'
import { driverTitle } from '@domain/drivers'
import type { DriverWay } from '@domain/item'

/*
  Keeping a driver as its compact form (driver-form.tsx) left it (FR-150): what the tree's add row
  and the driver's panel both write.
*/

/** All that the form sets: the metric that moves, which way, why people believe it, and part-of. */
export type DriverFields = { from: Definition; way: DriverWay; why: string; part: boolean }

/** A driver with the form's fields, moving `to`: its title is the sentence they make. */
export const withFields = (fact: Fact, to: string, f: DriverFields): Fact => ({
  ...fact,
  title: driverTitle(f.from.name, to, f.way),
  summary: f.why,
  moves: { from: f.from.name, to, way: f.way, part: f.part },
})

/**
 * Keeps a driver as the form left it, and answers its id: as the person's draft, published at once
 * by an owner of its domain, or sent to them by anyone else. A change to a published driver is a
 * new version of it, as from the editor; a draft of their own is published or sent as itself.
 */
export function useSaveDriver() {
  const me = useMe()
  const domains = useDomains()
  const write = useWrite()
  return async (
    fact: Fact,
    {
      isNew,
      asDraft = false,
      offerOpen = false,
    }: { isNew: boolean; asDraft?: boolean; offerOpen?: boolean },
  ) => {
    // The toast of a driver written from the tree offers to open its panel, which stays shut.
    const open = (id: string) =>
      offerOpen ? { action: { label: 'Open', onClick: () => openDock('context', id) } } : {}
    if (asDraft) {
      const { id } = await write('saveDraft', { fact: { ...fact, status: 'Draft' }, isNew })
      if (offerOpen) toast('Draft saved', { description: 'Only you can see it.', ...open(id) })
      return id
    }
    const domain = domains[fact.domain]
    if (publishesNow(fact, me, domains)) {
      const { id, checkDates } = await write('saveItem', {
        fact: { ...fact, status: 'Live', checkedBy: me.name, checkedOn: dateLabel(today()) },
        isNew,
      })
      toast(isNew || fact.status === 'Draft' ? 'Published' : 'Saved', {
        description: withCheckDates('People read it on both metrics.', checkDates),
        ...open(id),
      })
      return id
    }
    const to = domain?.owners[0] ?? ''
    const { id, published, checkDates } = await write('sendSuggestion', {
      fact,
      sent: {
        ...(isNew ? {} : { factId: fact.id }),
        title: fact.title,
        by: me.name,
        to,
        domain: fact.domain,
        at: 'just now',
      },
    })
    toast(published ? 'Published' : `Sent to ${to}, owner of ${domain?.name ?? fact.domain}`, {
      description: published
        ? withCheckDates('People read it on both metrics.', checkDates)
        : 'It is published once an owner decides.',
      ...open(id),
    })
    return id
  }
}
