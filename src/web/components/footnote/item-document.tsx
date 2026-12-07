import { cn } from '@/lib/utils'
import { DriverMoves } from '@/components/footnote/driver-way'
import { MentionText } from '@/components/footnote/mention-chip'
import { NameWord, PeopleWords } from '@/components/footnote/name-card'
import { ContextText } from '@/components/footnote/context-text'
import {
  ArchiveIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  ClockIcon,
  ExternalLinkIcon,
  UserRoundIcon,
} from '@/components/icons'
import { DetailsBody, detailsSummary } from '@/components/footnote/details-body'
import { PeekFact, PeekFacts } from '@/components/footnote/peek'
import { SourcePassages } from '@/components/footnote/source-text'
import { DocFold, prose } from '@/components/footnote/doc'
import { Badge } from '@/components/ui/badge'
import type { Fact } from '@/model/items'
import { ownersOf } from '@/model/people'
import { useDomains } from '@/lib/workspace'

// A context item as people read it: the title (with its status only when it isn't Live), the
// text, then who owns it and where it comes from, and everything else folded into Details. The one
// view of an item, so the item's page and a review's Preview of the suggested version can't drift.

export function ItemDocument({
  fact,
  heading: Heading = 'h1',
  preview,
}: {
  fact: Fact
  /** The title's level: the page's own heading on the item's page, under the review's elsewhere. */
  heading?: 'h1' | 'h2' | 'h3'
  /**
   * A version not published yet, shown as it will read once it is. What only publishing sets, the
   * day it was checked, says so instead of a date.
   */
  preview?: boolean
}) {
  const domains = useDomains()
  return (
    <div data-slot="item-document">
      <div className="mb-5 flex flex-wrap items-start gap-x-3 gap-y-2 sm:mb-6">
        <Heading className="text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">
          {fact.title}
        </Heading>
        {fact.status !== 'Live' && (
          <Badge variant="outline" className="mt-1.5 text-muted-foreground sm:mt-2">
            {fact.status}
          </Badge>
        )}
      </div>
      {/* A driver names its two metrics, which its title says as a sentence (FR-150). */}
      {fact.moves && (
        <div className="-mt-2 mb-5 flex sm:mb-6">
          <DriverMoves moves={fact.moves} />
        </div>
      )}
      <div className={cn('flex flex-col gap-3 text-base leading-7 text-pretty', prose)}>
        <p>
          <MentionText text={fact.summary} />
        </p>
        {fact.body && <ContextText text={fact.body} />}
        {fact.quote && (
          <blockquote className="mt-2 border-l-2 pl-4 text-muted-foreground">
            <SourcePassages text={fact.quote} code="text-sm" />
          </blockquote>
        )}
      </div>
      <div className="mt-6 flex flex-col gap-3 border-t pt-4 text-sm">
        <PeekFacts>
          {fact.status === 'Archived' ? (
            <PeekFact icon={ArchiveIcon}>
              <NameWord of={{ kind: 'domain', id: fact.domain }}>
                {domains[fact.domain]?.name ?? fact.domain}
              </NameWord>{' '}
              - archived, agents don't get it
            </PeekFact>
          ) : fact.status === 'Waiting' ? (
            <PeekFact icon={ClockIcon}>
              <NameWord of={{ kind: 'domain', id: fact.domain }}>
                {domains[fact.domain]?.name ?? fact.domain}
              </NameWord>{' '}
              - waiting for review
              {fact.by && (
                <>
                  , sent by <NameWord of={{ kind: 'person', name: fact.by }}>{fact.by}</NameWord>
                </>
              )}
              , agents don't get it until it is published
            </PeekFact>
          ) : fact.status === 'Draft' ? (
            <PeekFact icon={CircleDashedIcon}>
              <NameWord of={{ kind: 'domain', id: fact.domain }}>
                {domains[fact.domain]?.name ?? fact.domain}
              </NameWord>{' '}
              - your draft, only you can see it. Agents don't get it until it is published
            </PeekFact>
          ) : (
            <PeekFact icon={CircleCheckIcon}>
              <NameWord of={{ kind: 'domain', id: fact.domain }}>
                {domains[fact.domain]?.name ?? fact.domain}
              </NameWord>{' '}
              - owned by <PeopleWords names={ownersOf(fact, domains)} /> -{' '}
              {preview ? 'checked when you publish it' : `checked ${fact.checkedOn}`}
            </PeekFact>
          )}
          {fact.said && (
            <PeekFact icon={UserRoundIcon}>
              <b>{fact.said}</b> - no link
            </PeekFact>
          )}
          {fact.source && (
            <PeekFact icon={ExternalLinkIcon}>
              <a
                href={fact.source}
                target="_blank"
                rel="noreferrer"
                className="font-medium break-all text-primary underline-offset-4 hover:underline"
              >
                {fact.source.replace('https://', '')}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </PeekFact>
          )}
        </PeekFacts>
        <div className="mt-1">
          <DocFold label="Details" summary={detailsSummary(fact)}>
            <div className="pt-1">
              {/* The quote is in the text above, and the item page's side panel has Related. */}
              <DetailsBody fact={fact} leaveOut={['source', 'related']} />
            </div>
          </DocFold>
        </div>
      </div>
    </div>
  )
}
