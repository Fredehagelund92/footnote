/**
 * The Inbox of Footnote v1 on the API (docs/product.md, section 5): one read that joins what needs the
 * person, grouped by need (`inbox.feed`), which cards they opened
 * (`cards.markRead`), the one decision a card offers (`cards.decide`), the cards they put in Later
 * until a day (`cards.later`, `cards.bringBack`), and the setup checklist of a new workspace
 * (`setup.state`). Every count from agents is a count only, and a count under the
 * minimum reads as hidden (FR-614).
 */
import * as z from 'zod/mini'
import { alertCardRules } from '../domain/alerts.ts'
import { appFamilies } from '../domain/app-family.ts'
import { cardGroups, cardActions, setupSteps } from '../domain/inbox.ts'
import { familyFoundKinds } from '../domain/family-found.ts'
import { familyMeaningSources } from '../domain/family-meaning-line.ts'
import { nameFlagCodes, nameStates } from '../domain/source-names.ts'
import { raiseSubjectSchema } from './alerts.ts'
import { areaIdField, areaNameSchema } from './areas.ts'
import { proposalActions } from '../domain/proposal.ts'
import { checkAnswers } from '../domain/questions.ts'
import { syncedSchema } from './review-path.ts'
import { undoOfferSchema } from './undo.ts'

/** A count from agents: null when it is above zero and under the minimum (FR-614). */
const shownCount = z.nullable(z.number())

/**
 * Ask someone who knows: the day the card's link was last copied, never who opened it; null until
 * an owner copies one.
 */
const askedSchema = z.nullable(z.object({ copiedOn: z.string() }))

const cardBase = {
  /** The card's own name, stable across reads: "proposal:<id>", "gap:<id>", "feedback:<id>", "check:<item>", "look:<domain>", "alert:<raise>", "drafts:yours". */
  id: z.string(),
  areaId: z.string(),
  /** When what it shows happened. */
  at: z.string(),
  opened: z.boolean(),
  /** Decided or closed, with how and when; null while it needs someone. */
  done: z.nullable(z.object({ outcome: z.string(), at: z.string() })),
}

/**
 * One card, by what happened (the Inbox's groups: Names, Nothing written yet, Reported, Saved questions,
 * Alerts, Mentioned you, Needs a recheck, Suggestions, Your drafts).
 */
export const cardSchema = z.union([
  z.object({
    ...cardBase,
    group: z.literal('names'),
    /** The domain of the names, when they share one: names can belong to none (CON-206). */
    areaId: z.nullable(z.string()),
    /**
     * The names Accept all takes, the ones that need a look first, and the tool that gave them: the
     * definitions integration's, one on at a time (CON-120).
     */
    ready: z.number(),
    flagged: z.number(),
    /** Of the names that wait, the families of near-identical metrics (FR-142). */
    families: z.number(),
    /** The values people added in Definitions that wait for the person to publish. */
    values: z.number(),
    tool: z.string(),
  }),
  z.object({
    ...cardBase,
    group: z.literal('suggestion'),
    proposalId: z.string(),
    number: z.number(),
    title: z.string(),
    action: z.enum(proposalActions),
    itemId: z.nullable(z.string()),
    /** Who sent it; null when a content source's read made it, which `synced` names. */
    from: z.nullable(z.object({ personId: z.string(), name: z.nullable(z.string()) })),
    writtenBy: z.nullable(z.enum(['agent', 'source', 'writing_help'])),
    /** The agent that sent it, by its name then (FR-420); null for anything an agent didn't send. */
    agent: z.nullable(z.string()),
    synced: z.nullable(syncedSchema),
    /** The person read the version under review: it may go out with the others they read (FR-226). */
    read: z.boolean(),
    /** What needs care before publishing: claims to check, and whether it clashes with live context. */
    care: z.object({ claims: z.number(), clash: z.boolean() }),
  }),
  z.object({
    ...cardBase,
    group: z.literal('gap'),
    gapId: z.string(),
    ref: z.string(),
    /** What agents asked about, in words: never their words, which are not kept. */
    title: z.string(),
    scope: z.object({
      metrics: z.array(z.string()),
      values: z.array(z.string()),
      dimensions: z.array(z.string()),
      month: z.nullable(z.string()),
    }),
    /** How often agents found nothing for it this week. */
    times: shownCount,
    /** The first and the last day it was asked about and nothing was found, as UTC days. */
    firstSeen: z.string(),
    lastSeen: z.string(),
    /**
     * How often agents found nothing for it each week from Monday (UTC): the last 8 weeks since the
     * week of its first day, oldest first and this week last, a week of none as 0.
     */
    weeks: z.array(z.object({ week: z.string(), calls: shownCount })),
    /**
     * How often agents found nothing for it since its first day: null under the minimum, and a floor
     * (`atLeast`) where the exact total would give a hidden week away.
     */
    total: z.object({ calls: shownCount, atLeast: z.boolean() }),
    /**
     * How often people said this week that it is missing, with Tell the owner in Ask: the card
     * reaches only those who manage the gap, who see its reports in full.
     */
    told: z.number(),
    /** Agents get something on a missing gap's topic by now, though its card is still open. */
    written: z.boolean(),
    /** The draft started from it, if any. */
    draft: z.nullable(z.string()),
    asked: askedSchema,
  }),
  z.object({
    ...cardBase,
    group: z.literal('flag'),
    /** What it was sent as: an agent's anonymous feedback, or a person's named report from Ask. */
    source: z.enum(['agent', 'ask']),
    /** The record behind it: the feedback's id, or the named report's. */
    feedbackId: z.string(),
    verdict: z.enum(['wrong', 'unclear']),
    note: z.nullable(z.string()),
    /** Who sent a named report; null for an agent's feedback, which keeps nobody. */
    by: z.nullable(z.string()),
    /** The kind of agent that sent an agent's feedback (FR-410), never a person; null for a named report. */
    agent: z.nullable(z.enum(appFamilies)),
    /** A named report's question, right words and link, as its sender wrote them. */
    question: z.nullable(z.string()),
    correction: z.nullable(z.string()),
    link: z.nullable(z.string()),
    /** The suggestion its right words became, while it waits for an owner: its id. */
    suggestion: z.nullable(z.string()),
    /** The context the reported answer gave, as agents got it, first first; empty when unknown. */
    items: z.array(z.object({ id: z.string(), title: z.string() })),
  }),
  z.object({
    ...cardBase,
    group: z.literal('mention'),
    /** The thread, as the app names it: "review:<suggestion id>" or "context:<item id>". */
    subject: z.string(),
    /** What the thread hangs on: the suggestion's or the item's title. */
    title: z.string(),
    /** The newest comment there that mentions the person and that they haven't read. */
    commentId: z.string(),
    from: z.object({ personId: z.string(), name: z.nullable(z.string()) }),
    excerpt: z.string(),
  }),
  z.object({
    ...cardBase,
    group: z.literal('look'),
    /** The domain's saved questions that need a look now, the newest to need one first (FR-526). */
    questions: z.array(z.object({ id: z.string(), question: z.string() })),
  }),
  z.object({
    ...cardBase,
    group: z.literal('alert'),
    /** The raise behind it, and the rule that raised it. */
    raiseId: z.string(),
    rule: z.enum(alertCardRules),
    /** What the rule found, in counts and scopes only (FR-614). */
    title: z.string(),
    /** Where its one action goes: a topic's answer panel, a page, or an integration. */
    subject: raiseSubjectSchema,
  }),
  z.object({
    ...cardBase,
    group: z.literal('drafts'),
    /** The domain of the drafts, when they share one. */
    areaId: z.nullable(z.string()),
    /**
     * The person's own drafts that wait for them, oldest first (FR-139): each one imported, written
     * by their agents (FR-145), or not saved for DRAFT_OLD_DAYS days. Only they can see them; they
     * send or publish them all at once.
     */
    drafts: z.array(
      z.object({ id: z.string(), areaId: z.string(), from: z.enum(['import', 'agent', 'old']) }),
    ),
  }),
  z.object({
    ...cardBase,
    group: z.literal('check'),
    itemId: z.string(),
    title: z.string(),
    /**
     * Its check date passed, a definition it relies on changed at its source, or a family of
     * metrics it is about was split back into its metrics (FR-142).
     */
    reason: z.enum(['date', 'source', 'family']),
    /** The definitions that changed at their source since the item was checked, with the day each changed; empty for a date. */
    changed: z.array(z.object({ name: z.string(), on: z.string() })),
    /**
     * The families it is about that were split, each with the metrics it still reaches agents
     * through, by name; empty for any other reason.
     */
    families: z.array(z.object({ name: z.string(), metrics: z.array(z.string()) })),
    lastChecked: z.object({ on: z.nullable(z.string()), by: z.nullable(z.string()) }),
    asked: askedSchema,
    /**
     * What people answered on its link since it was last checked, newest first, each under their
     * name: the owner reads it and still does the check.
     */
    answers: z.array(
      z.object({
        by: z.nullable(z.string()),
        answer: z.enum(checkAnswers),
        endedOn: z.nullable(z.string()),
        words: z.nullable(z.string()),
        link: z.nullable(z.string()),
        at: z.string(),
      }),
    ),
  }),
])
export type Card = z.infer<typeof cardSchema>

/**
 * A suggestion the person sent that waits on an owner, that an owner returned to them, or that an
 * owner closed in the last two weeks.
 */
export const waitingSchema = z.object({
  proposalId: z.string(),
  title: z.string(),
  areaId: z.nullable(z.string()),
  sentAt: z.nullable(z.string()),
  waitingFor: z.array(z.string()),
  /**
   * Returned with a note, by whom and when: it waits on the person, who edits it and sends it
   * again. The note is the first comment of its discussion. Null while it waits on an owner.
   */
  returned: z.nullable(z.object({ by: z.nullable(z.string()), at: z.string() })),
  /**
   * Closed by an owner, who said why: it is not published. `read` once the person opened it in
   * their Inbox (card `closed:<proposal id>`). Null for anything else.
   */
  closed: z.nullable(
    z.object({ by: z.nullable(z.string()), at: z.string(), reason: z.string(), read: z.boolean() }),
  ),
})

/** A card the person put in Later, and when it comes back (FR-623). */
export const laterSchema = z.object({
  card: z.string(),
  until: z.string(),
  back: z.boolean(),
})
export type Later = z.infer<typeof laterSchema>

export const feedInputSchema = z.object({
  /** Needs me (the default), or All: also what waits on others and what is done. */
  tab: z.optional(z.enum(['needs', 'all'])),
})
export const feedSchema = z.object({
  /**
   * This week's questions from agents, counts only: no words, no names. The same count as Ask's
   * Asked this week, over the same last 7 full days and as this person may have it.
   */
  week: z.object({
    asked: shownCount,
    /** What Asked this week's rows show together: "143+" when `asked` is null. */
    askedAtLeast: z.number(),
    /**
     * Whether an agent asked today while the 7 full days, which leave today out, hold no call:
     * the week line then says agents asked today, never that they asked nothing. False whenever
     * the week holds a call. A yes or no only: no count, no topic and no domain.
     */
    askedToday: z.boolean(),
    found: shownCount,
    nothing: shownCount,
    /** What most questions that found nothing were about, in words; null when under the minimum. */
    mostAbout: z.nullable(z.string()),
  }),
  groups: z.array(z.object({ group: z.enum(cardGroups), count: z.number() })),
  cards: z.array(cardSchema),
  waiting: z.array(waitingSchema),
  /**
   * Later (FR-623): the cards of this read that the person put away, each with when it comes back,
   * soonest first. Only for them: another owner of the same card never sees it. `back` once that
   * time came: the card is back until the person opens or decides it. A decided card is never here.
   */
  later: z.array(laterSchema),
})
export type Feed = z.infer<typeof feedSchema>

export const cardIdSchema = z.string().check(z.regex(/^[a-z]+:[A-Za-z0-9_.:-]{1,80}$/))
export const markCardsReadSchema = z.strictObject({
  cards: z.array(cardIdSchema).check(z.minLength(1), z.maxLength(100)),
})

/**
 * Puts cards in Later until a time (FR-623), for the person only: a card already there takes the new
 * time. The time is a moment, so the app names the start of the day the person picked, in their own
 * time zone. It is after now and at most LATER_MOST_DAYS ahead.
 */
export const putLaterSchema = z.strictObject({
  cards: z.array(cardIdSchema).check(z.minLength(1), z.maxLength(100)),
  until: z.iso.datetime({ offset: true }),
})
/** Brings cards back from Later now (FR-623). */
export const bringBackSchema = z.strictObject({
  cards: z.array(cardIdSchema).check(z.minLength(1), z.maxLength(100)),
})
/**
 * The cards a Later write changed, each with when it was due back before (`was`), so the app takes
 * the write back exactly: null for a card that was not in Later.
 */
export const laterResultSchema = z.object({
  cards: z.array(z.object({ card: cardIdSchema, was: z.nullable(z.string()) })),
})
export type LaterResult = z.infer<typeof laterResultSchema>

export const decideCardSchema = z.strictObject({
  card: cardIdSchema,
  action: z.enum(cardActions),
  reason: z.optional(z.string().check(z.minLength(1), z.maxLength(500))),
})
export const decideCardResultSchema = z.object({
  /** The edition the decision published, if it published one (Still true, Archive). */
  edition: z.nullable(z.string()),
  undo: undoOfferSchema,
})

/** A name a read made (FR-141): what it would be, and whether it needs a look first. */
export const sourceNameSchema = z.object({
  /** The vocabulary key it takes. */
  key: z.string(),
  /** A metric, a dimension, or a family of metrics that goes live with its variants (FR-142). */
  kind: z.enum(['metric', 'dimension', 'metric_group']),
  name: z.string(),
  aliases: z.array(z.string()),
  /** The members it links once accepted, and those a live term links already. */
  definitionRefs: z.array(z.string()),
  linked: z.array(z.string()),
  areaId: z.nullable(z.string()),
  /** The source's description, as a copy (CON-207). */
  description: z.nullable(z.string()),
  /** The tool that gave it, as people say it ("dbt"). */
  tool: z.string(),
  /** The source that read it, by its id in Integrations: its page counts its families. */
  source: z.string(),
  state: z.enum(nameStates),
  flags: z.array(z.object({ code: z.enum(nameFlagCodes), message: z.string() })),
  /** An owner left it out; otherwise it is a date or an id, which stay out by themselves. */
  leftByOwner: z.boolean(),
  /**
   * A family's variants, counted, what tells them apart in words (["Currency", "Channel"]), and how
   * it was found (D1, D6): declared in the tool, found from the calculation, found from a rate, or
   * suggested by the names alone. They go live with it, and are never listed one by one, but for a family the names alone
   * suggest: its variants' names (`names`), as the owner publishes them as one family or apart.
   * Null for any other name.
   */
  family: z.nullable(
    z.object({
      variants: z.number(),
      by: z.array(z.string()),
      found: z.enum(familyFoundKinds),
      /** The variants' names, of a family the names alone suggest; empty for any other. */
      names: z.array(z.string()),
      /** The values its variants hold for each of `by`, each once: `[["EUR", "USD"], ["web"]]`. */
      values: z.array(z.array(z.string())),
      /**
       * What it would mean once published (M1), as the catalogue works it out from its variants'
       * own words: their common words, each value as the axis it stands for ("in {Currency}"), or
       * none. `agree` counts the variants that share them, `differing` those that say otherwise.
       * Null for a family already live, whose meaning its page gives.
       */
      meaning: z.nullable(
        z.object({
          source: z.enum(familyMeaningSources),
          words: z.nullable(z.string()),
          agree: z.number(),
          /** The variant the others are converted from, as the card shows variants; else null. */
          base: z.nullable(z.string()),
          differing: z.number(),
        }),
      ),
    }),
  ),
})
export type SourceNameRead = z.infer<typeof sourceNameSchema>

/**
 * A value someone added to a dimension in Definitions, waiting for an owner of the dimension's
 * domain or an admin to publish it (values without figures): a suggestion of its own.
 */
export const waitingValueSchema = z.object({
  /** The suggestion, by id. */
  id: z.string(),
  /** The value's key: `val:market/norway`. */
  key: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  /** How the data writes it, as an agent's filter passes it. */
  writtenAs: z.array(z.string()),
  dimension: z.object({ key: z.string(), name: z.string() }),
  areaId: z.nullable(z.string()),
  by: z.object({ personId: z.string(), name: z.nullable(z.string()) }),
  at: z.string(),
})
export type WaitingValue = z.infer<typeof waitingValueSchema>

export const namesSchema = z.object({
  /** The names as the person read them: a decision on an older list is refused. */
  revision: z.string(),
  names: z.array(sourceNameSchema),
  /** The values people added that wait for the person to publish, oldest first. */
  values: z.array(waitingValueSchema),
  /**
   * The domain the names with none go under when they are published (F08), for an admin: a
   * domain that exists (`id`), or a new one of this name (`id` null), as `namesPlace` offers it.
   * `names` is how many wait with no domain. Null when every name has one, or for anyone else.
   */
  place: z.nullable(z.object({ id: z.nullable(z.string()), name: z.string(), names: z.number() })),
})
export type NamesRead = z.infer<typeof namesSchema>

/** The most names one decision takes: a whole model, as a read gives it. */
export const NAMES_MAX = 20_000

const nameKeySchema = z.string().check(z.regex(/^(?:metric|dim|group):[a-z0-9_]+$/))
export const decideNamesSchema = z.strictObject({
  revision: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
  /** The names to make live: `name` only when the person changed it. */
  accept: z
    .array(
      z.strictObject({
        key: nameKeySchema,
        name: z.optional(z.string().check(z.minLength(1), z.maxLength(200))),
        /**
         * A family Footnote suggests, published apart (Keep them separate): each of its variants
         * by its own name, and no family. Never a family its tool declares, nor one live already.
         */
        apart: z.optional(z.literal(true)),
      }),
    )
    .check(z.maxLength(NAMES_MAX)),
  leaveOut: z.array(nameKeySchema).check(z.maxLength(NAMES_MAX)),
  /** The waiting values to publish and to leave out, by suggestion. */
  values: z._default(
    z.strictObject({
      accept: z.array(z.string().check(z.uuid())).check(z.maxLength(NAMES_MAX)),
      leaveOut: z.array(z.string().check(z.uuid())).check(z.maxLength(NAMES_MAX)),
    }),
    { accept: [], leaveOut: [] },
  ),
  /**
   * The domain the names published with no domain go under (F08), by an admin: one that exists, or
   * a new one of this name, which is made and owned by whoever publishes. Their views are mapped to
   * it, so the reads after give it too. Left out, they stay shared, as before.
   */
  domain: z.optional(
    z.union([z.strictObject({ id: areaIdField }), z.strictObject({ name: areaNameSchema })]),
  ),
})
export type DecideNames = z.infer<typeof decideNamesSchema>
/** A decision as the app sends it: `values` left out decides none. */
export type DecideNamesInput = z.input<typeof decideNamesSchema>
export const decideNamesResultSchema = z.object({
  /** The edition that made them live; null when nothing was accepted. */
  edition: z.nullable(z.string()),
  accepted: z.number(),
  leftOut: z.number(),
  /** The waiting values published and left out. */
  values: z.object({ accepted: z.number(), leftOut: z.number() }),
  /**
   * The names that wait after the decision, as `names` reads them: an owner decides one name
   * after another, and the card shows the next list without reading it again.
   */
  waiting: namesSchema,
})
export type NamesDecision = z.infer<typeof decideNamesResultSchema>

export const setupSchema = z.object({
  steps: z.array(z.object({ id: z.enum(setupSteps), done: z.boolean() })),
  done: z.boolean(),
  /**
   * The definitions the server's own configuration reads, such as a model folder: the source's id
   * and where its read stands: still on its way, read, or ended without a good read. Null when the
   * server reads none, and the definitions step offers to connect a tool.
   */
  serverSource: z.nullable(
    z.object({ id: z.string(), state: z.enum(['reading', 'read', 'failed']) }),
  ),
})
export type Setup = z.infer<typeof setupSchema>
