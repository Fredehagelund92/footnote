import { FlaskConicalIcon, PencilIcon, PlusIcon } from '@/components/icons'
import { DockFrame, PeekBar } from '@/components/dock'
import { TypeTile } from '@/components/footnote/definition'
import { DefinitionDetails } from '@/components/footnote/definition-details'
import { DefinitionRelations } from '@/components/footnote/definition-relations'
import DimensionValues from '@/components/footnote/dimension-values'
import type { FamilyParts } from '@/components/footnote/family-parts'
import {
  FamilyHead,
  FamilyPartsProvider,
  FoundBy,
  VariesBy,
} from '@/components/footnote/family-peek'
import { FamilyBuilt } from '@/components/footnote/family-split'
import { DockStepper } from '@/components/footnote/list'
import { PeekLink, PeekTitle } from '@/components/footnote/peek'
import { Button } from '@/components/ui/button'
import { kindName, useGlossary, type Definition } from '@/lib/definitions'
import { askInDock } from '@/lib/dock'
import { href, navigate, useRoute } from '@/lib/router'
import { useMe } from '@/lib/workspace'

// The definition quick view, beside Context, Ask, the Inbox and the rest: its page in the panel's
// width (design direction A, "the sentence, large"). The name with what it is, then the page's own
// body (definition-details.tsx): the meaning as the largest words, Also called in one line with
// Add a name, a metric's Built from tree and Used by, the context about it, and the closed rows,
// each with a line of what it holds. A family's Variants row holds the values its variants hold,
// with the usual variant an owner picks, and the variant a search found it by sits under its
// sentence. The one action is the footer's. Loaded when a quick view first opens (main.tsx fetches
// it once the browser is idle), so none of it is in the first load.

export default function DefinitionPanel({ d, parts }: { d: Definition; parts: FamilyParts }) {
  const glossary = useGlossary()
  const me = useMe()
  const { query } = useRoute()
  const subject = glossary.meaningOf(d)
  const family = d.family
  const page = `/definitions/${encodeURIComponent(d.name)}`
  // An owner of its domain or an admin picks a family's usual variant.
  const canChange = me.admin || (!!d.domain && me.owns.includes(d.domain))
  const matched = family && query.get('variant')
  return (
    <FamilyPartsProvider parts={parts}>
      <DockFrame
        title="Definition"
        quietTitle
        actions={
          <PeekBar onExpand={() => navigate(page, { value: query.get('value') ?? undefined })}>
            <DockStepper list="definitions" kind="def" id={d.name} />
          </PeekBar>
        }
        footer={
          d.synced ? (
            subject.type === 'metric' && (
              // The footer's one action, so always the filled primary; the name is in the title right above.
              <Button
                nativeButton={false}
                render={
                  <a
                    href={href('/context/new', {
                      metric: d.name,
                      domain: d.domain,
                      from: 'definition',
                    })}
                  />
                }
              >
                <PlusIcon data-icon="inline-start" />
                Write context
              </Button>
            )
          ) : (
            <Button nativeButton={false} render={<a href={href(`${page}/edit`)} />}>
              <PencilIcon data-icon="inline-start" />
              Edit
            </Button>
          )
        }
      >
        {/* Keyed by the name, so stepping to another definition starts its body afresh while the
            frame, and the focus in its title, stay. */}
        <div key={d.name} className="flex flex-col gap-6 px-4 py-6 @md:px-5">
          <div>
            {family ? (
              <FamilyHead name={d.name} family={family} count={family.variants.length} />
            ) : (
              <>
                <PeekTitle lead={<TypeTile d={d} size="lg" />}>{d.name}</PeekTitle>
                <p className="mt-1 pl-10 text-sm text-pretty text-muted-foreground">
                  {kindName(d)}
                </p>
              </>
            )}
          </div>
          <DefinitionDetails
            d={d}
            panel
            found={matched && <FoundBy family={family} name={matched} />}
            variants={family && <VariesBy d={d} family={family} canChange={canChange} />}
            built={family && <FamilyBuilt d={d} />}
            relations={!family && d.synced && d.type === 'metric' && <DefinitionRelations d={d} />}
            values={d.type === 'dimension' && d.synced && !d.sameAs && <DimensionValues d={d} />}
          />
          <div className="-mt-3">
            <PeekLink
              icon={FlaskConicalIcon}
              onClick={() =>
                askInDock(
                  subject.type === 'dimension'
                    ? `How did orders change by "${subject.name}" last month?`
                    : `How did ${subject.name} change last month?`,
                  { trail: true },
                )
              }
            >
              Try it with a question
            </PeekLink>
          </div>
        </div>
      </DockFrame>
    </FamilyPartsProvider>
  )
}
