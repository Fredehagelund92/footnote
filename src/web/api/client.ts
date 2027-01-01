/**
 * The one boundary between the web app (src/web) and its data: `FootnoteApi`. Two bindings
 * implement it. The mock binding (mock/) answers from the demo world's fixtures and runs its rules
 * in memory, with the scenarios a review needs (a page that loads slowly or fails, being offline, a
 * fresh install). The http binding (http.ts) talks to the Footnote service through the API contract
 * (src/contract). `index.ts` picks one; no page knows which.
 *
 * Reads are per screen where a screen joins many sources (a `*Page` read is the one its loading
 * state shows), and shared where many places read the same thing (the session, the workspace, the
 * library). Writes are one operation each. A write that can be taken back answers with an `undo`
 * token, and `undo` puts back exactly what it changed. Both bindings throw `ApiError` (errors.ts).
 */
import type { JSONContent } from '@tiptap/core'
import type { HostingValue } from '@contract/admin'
import type { ConnectRequest } from '@contract/connections'
import type { AskedMarks } from '@contract/gaps'
import type { AnswerQuestion, Question, QuestionLink } from '@contract/questions'
import type { MyShare, MyShares, ShareChatInput, SharedChat } from '@contract/shared-chats'
import type { AgentToolName } from '@domain/agents'
import type { FiscalYearStart } from '@domain/dates'
import type { FamilyMeaningChoice } from '@domain/family-meaning-line'
import type { ObsFilter, TopicSum, ValueGroup, ValueSort } from '@domain/obs-filters'
import type { ScopeSearchResult } from '@contract/scope'
import type { ReactionEmoji } from '@/components/templates/comment-box/types'
import type { FactAction, Skip } from '@/lib/bulk'
import type { Definition, DefinitionType, KeptApart, SynonymCheck } from '@/lib/definitions'
import type { Link } from '@/lib/links'
import type { Answer, AskedWeek, AskInput, Example, SentReport, Thread } from '@/model/ask'
import type { AskLive } from '@/model/ask-turn'
import type { HelpLive, HelpReply } from '@/model/writing-help'
import type { CommentAnchor, Comments, MentionNote, Subject } from '@/model/comments'
import type { DomainId, Fact, Kind, LogEntry, Metric, Sent, WrittenKind } from '@/model/items'
import type { Version, VersionPair } from '@/model/history'
import type { DecideNamesInput, NamesDecision, NamesRead } from '@contract/inbox'
import type {
  AddValuesResult,
  ChangeValueInput,
  ChangeValueResult,
  DecideValues,
  DecideValuesResult,
  MergeValues,
  MergeValuesResult,
  HeldValues,
  HeldValuesInput,
  ValuePage,
  ValuePageInput,
  WaitingValues,
  WrittenValueInput,
} from '@contract/values'
import type { Conflict, ConflictDecision, ConflictRow, SettleConflict } from '@/model/conflicts'
import type { InboxCard, LaterMark, Outcome, Waiting } from '@/model/inbox'
import type { Alerts, RaisedPage, RuleId } from '@/model/alerts'
import type {
  ConnectChoice,
  LeftOutView,
  ConnectedSource,
  ConnectForm,
  ConnectTest,
  ConnectValues,
  IntegrationsView,
  SourcePage,
} from '@/model/integrations'
import type { Connected, LivePhase } from '@/lib/connect'
import type { AutoPublish, DomainPolicies, Policy } from '@/lib/policies'
import type { Filters, SavedView } from '@/lib/obs-views'
import type { ObsData, Range } from '@/model/observability'
import type { Replay, When } from '@/model/replay'
import type { Domain, Invite, Person } from '@/model/people'
import type { Relation, Review } from '@/model/review'
import type { DraftTry } from '@/model/draft-try'
import type { SettingGroup } from '@/model/settings'
import type { SavedQuestion } from '@/model/saved-questions'

/* ---------- session and workspace ---------- */

export type { ConnectRequest }

export type Session = {
  /** Who is signed in, by name; null when nobody is. */
  user: string | null
  /** A new install shows the setup checklist until it is done. */
  install: 'new' | 'normal'
  /** The mock's new install (`?demo=setup`): no demo context or cards, only what this visit adds. */
  fresh: boolean
  /** The label naming this install (FOOTNOTE_PROFILE_LABEL) for the header; null when none is set. */
  profileLabel: string | null
  /**
   * Who answers in Ask: an AI model; the service's scripted reader (MODELS=mock), whose answers
   * list what is written; or the mock build's own reader, a design preview of Ask.
   */
  answeredBy: 'model' | 'reader' | 'preview'
}

export type Workspace = {
  /** The workspace's name, as an admin set it in General. */
  name: string
  domains: Domain[]
  /** The members. */
  people: Person[]
  /** The open invites: nobody here yet, and never anyone's stand-in as a domain's owner. */
  invites: Invite[]
  /** What the company does, in its own words: Ask and agents read it as background. */
  about: string
  /**
   * Whether writing help is there to ask in the editor: an admin turned it on, and an AI model is
   * connected.
   */
  writingHelp: boolean
  /** The day the workspace's fiscal year starts on, once an admin set it: what Q3 means here. */
  fiscalYearStart?: FiscalYearStart
  /**
   * Which steps of a new install's setup checklist are done, by step id (lib/setup.ts), and the
   * definitions the server's own configuration reads, such as a model folder: its source's id and
   * where its read stands. Null when the server reads none.
   */
  setup: {
    done: Record<string, boolean>
    serverSource: { id: string; state: 'reading' | 'read' | 'failed' } | null
  }
}

/**
 * The vocabulary the definitions source names: its metrics and its dimensions, each with its id
 * (`channel`, as its keys name it: `dim:channel`), how many values it has and the ones context
 * names.
 */
export type Vocabulary = {
  metrics: Metric[]
  dimensions: {
    id: string
    name: string
    /** How many live values it has. */
    count: number
    /**
     * The values context names, each by name and by its id as its key names it (`norway` in
     * `val:market/norway`). A dimension can hold 100,000 values: the rest stay on the service, a
     * page at a time (`getValuePage`). Look them up through `lib/value-lookup.ts`.
     */
    values: { id: string; name: string }[]
    definition: string
  }[]
}

/** What the "Applies to" picker asks: words, and inside one dimension a page of its values. */
export type ScopeSearchInput = { q: string; dimension?: string; cursor?: string; limit?: number }
/** What it finds, as the service answers it. */
export type ScopeSearch = ScopeSearchResult
export type ScopeHit = ScopeSearchResult['metrics'][number]

/** A few quiet lines on what someone did lately. */
export type Activity = { what: string; when: string }

/** What an Observability page reads: its page, its range, and a domain or a kind of agent. */
export type ObsPageInput = { section: string; range: Range; domain?: DomainId; agent?: string }

/** The view a filter's counts follow: its range, a domain or a kind of agent, and the filters. */
export type ObsFilterView = Omit<ObsPageInput, 'section'> & { filters: ObsFilter[] }
/** A count as a reader may have it: null when hidden, what its shown parts add up to, and its topics. */
export type ObsSum = TopicSum
/** A dimension, with how many values it has and what was asked about it in the range. */
export type ObsDimension = {
  key: string
  name: string
  values: number
  /** How many of its values were asked about in the range: its values' first step lists them. */
  valuesAsked: number
  asked: ObsSum | null
}
/** The filter's first step: every dimension, the most asked about first, and the pinned ones. */
export type ObsDimensionList = {
  state: ObsData['state']
  dimensions: ObsDimension[]
  /** The dimensions an admin pinned for the workspace, in their order. */
  pinned: string[]
}
/** The filter's second step: a dimension's values a page at a time, or the words in every one. */
export type ObsValuesInput = ObsFilterView & {
  dimension?: string
  q: string
  cursor?: string
  sort: ValueSort
}
export type ObsValueList = {
  state: ObsData['state']
  groups: ValueGroup[]
  /** Values that match the words but were not asked about in the range, in every dimension searched. */
  notAsked: number
  nextCursor: string | null
}

/**
 * What a write that can be taken back offers: its token for `FootnoteApi.undo`, until `until`, the
 * service's end of the window (an ISO time; null when it is taken at any time). The screens offer
 * Undo for exactly that long (lib/undo.ts).
 */
export type UndoOffer = { token: string; until: string | null }

/** The result of a write that can be taken back. */
export type Undoable = { undo: UndoOffer }

/**
 * The new check dates (ISO) of what a publish served with a check date that had passed, one for
 * each; left out when every item kept its own.
 */
export type MovedCheckDates = { checkDates?: string[] }

/* ---------- the library ---------- */

/** Every context item the person may read, with what this visit did to them. */
export type Library = {
  items: Fact[]
  /** Items published this visit, and when, in words: the item says so on its page. */
  published: Record<string, string>
  /** Items the person opened, in the peek or on their page: only these can be confirmed again together. */
  viewed: Record<string, boolean>
  /** Changes made to many items at once, newest first. */
  log: LogEntry[]
}

/**
 * What search everywhere (the command palette) finds for some words, grouped, each group best
 * match first and a few long: context, definitions, domains and people.
 */
export type SearchHits = {
  items: { id: string; title: string; kind: Kind; domain: DomainId }[]
  definitions: {
    name: string
    type: DefinitionType
    sameAs?: string
    sourceNames: string[]
    /**
     * A family of metrics: how many variants it has, and the variant whose name the words found
     * when the family's own names do not have them.
     */
    variants?: { count: number; matched: string | null }
  }[]
  domains: { id: DomainId; name: string }[]
  people: { name: string }[]
}

/* ---------- the Inbox and the review ---------- */

/** The Inbox's cards and what was decided on them. A new install has none. */
export type Inbox = {
  /** Every card, each with the person whose Inbox it lands in. */
  cards: InboxCard[]
  /** Suggestions people sent that wait on an owner. */
  waiting: Waiting[]
  /** Suggestions sent from the editor this visit, waiting for an owner. */
  sent: Sent[]
  done: Record<string, Outcome>
  /** Cards the person has opened, in the quick view or the review: the unread dot goes. */
  opened: Record<string, boolean>
  /**
   * Suggestions the person has read in the review: the end of the change was on screen for a few
   * seconds, or they marked it read. Only these can be published together.
   */
  reviewed: Record<string, boolean>
  /**
   * This week's questions from agents, as counts: no question text, no names. A count under the
   * minimum is null, and so is what most questions that found nothing were about. The same count
   * as Ask's Asked this week: `askedAtLeast` is what its rows show together. The week is the last
   * 7 full days, so `askedToday` says an agent asked today when those days hold no call.
   */
  week: {
    asked: number | null
    askedAtLeast: number
    askedToday: boolean
    found: number | null
    nothing: number | null
    mostAbout: string | null
  }
  /** The comments that mention the person and that they haven't read, with what they hang on. */
  mentions: (MentionNote & { title: string })[]
  /**
   * The undecided cards the person put in Later, by card, soonest back first: only they see it,
   * and the card stays where it is for everyone else (FR-623).
   */
  later: Record<string, LaterMark>
}

/**
 * Where the check of the saved questions stands: running (so far `checked` of `total`), failed
 * after `checked` of `total`, or idle; when they were last checked; and the last eight weeks.
 */
export type SavedCheck = {
  run: 'idle' | 'running' | 'failed'
  checked: number
  total: number
  /** When they were last checked, as a page says it ("Today, 09:41"); null before the first check. */
  checkedAt: string | null
  /** The last eight weeks, oldest first: how many answered as saved at the end of each, of how many. */
  trend: { labels: string[]; same: number[]; total: number[] }
}

/** The workspace's switches an admin sets in Settings and on an integration's page. */
export type Settings = {
  /**
   * The address agents connect to, the MCP server's: the prompt and every agent's steps name it.
   * Null where this workspace serves no agents.
   */
  mcpAddress: string | null
  /** Which tools agents may call, by name: on unless an admin switched it off. */
  tools: Record<string, boolean>
  /**
   * Pause sharing, for an emergency: agents get no context at all, or none of one domain's.
   * `domain` is the domain paused, or null.
   */
  pause: { all: boolean; domain: DomainId | null }
  /** The integrations connected. */
  connected: string[]
}

export type { Relation } from '@/model/review'

export type { HostingValue }

/** Settings, Advanced: what an admin reads there, for the day someone needs it. */
export type Advanced = {
  /** Every tuning setting, read only, in groups: its value in words and who changed it last. */
  settings: SettingGroup[]
  /** Drafts and terms deleted for good, newest first, each with who, when and its domain. */
  deleted: { key: string; title: string; hint: string; domain: DomainId | null }[]
  /**
   * The people who left with drafts they never sent, each with how many (FR-139): only their
   * writer could read them, so an admin deletes them by count, unread.
   */
  left: { id: string; name: string; drafts: number }[]
  /** The history log's latest entries, newest first. `href` opens what an entry names. */
  history: { key: string; when: string; who: string; what: string; href?: string }[]
  /** What runs on its own: each job, when it last ran and how it went; null when unread. */
  jobs: { key: string; job: string; href?: string; last: string; result: string }[] | null
  /** The latest sealed editions, newest first. */
  editions: { label: string; sealed: string; change: string }[]
  /** Whether answer tests run on their own, and what a run would cost; null when unread. */
  answerTests: AnswerTestRuns | null
  /** Whether links people paste are read, and the hosts never read; null when unread. */
  links: LinkReading | null
  /** Whether people may share an Ask chat as a link; null when unread. */
  sharing: ChatSharing | null
  /** Whether people may write with writing help; null when unread. */
  writingHelp: WritingHelpSwitch | null
}

/** Sharing an Ask chat as a link (FR-721): on as installed, and the setting's version. */
export type ChatSharing = { on: boolean; version: number }

/** Writing help's switch: off as installed, and the setting's version. */
export type WritingHelpSwitch = { on: boolean; version: number }

/**
 * Reading the links people paste (FR-144): on as installed, and the hosts an admin listed never
 * to read, each covering its subdomains. Each setting's version, which a change names.
 */
export type LinkReading = { on: boolean; version: number; hosts: string[]; hostsVersion: number }

/**
 * Whether answer tests run on their own (decision 6), and what one run of every domain's active
 * questions is estimated to cost now: what an Admin reads before turning them on.
 */
export type AnswerTestRuns = {
  on: boolean
  /** The setting's version, which a change names. */
  version: number
  /** Whether a real model answers; on the scripted models a run costs nothing. */
  live: boolean
  domains: number
  questions: number
  costMicros: number
  /** A run estimated above this waits for an Admin, even with runs on. */
  budgetMicros: number
  model: string
  judge: string
}

/** A file for the person to save: its name and its text. */
export type Exported = { name: string; type: string; content: string }

/** A context item's page: the item and its versions, newest first. */
/**
 * A context item's own read: the item, its history, and the conflict its warning names (the item
 * in `item.disagreesWith`): the pair's address, whether the person may settle it, and how many
 * agent questions got both as a Conflict this week.
 */
export type ItemPage = {
  item: Fact
  history: Version[]
  conflict?: { key: string; canSettle: boolean; asked: number }
}

/**
 * Related: what an agent can follow from a context item or a definition with read_context, one
 * step, as people see it. The links in the text both ways and the owners' relations, in the order
 * agents follow them.
 */
export type Related = { links: Link[] }

/**
 * A change to many items at once: what it does, their edits, the drafts it deletes, and its line in
 * History. Where it moves them, the kind it gives them and the owner it adds or sets are named
 * too, so a binding that makes the change itself need not read them back from the edits.
 */
export type BulkChange = {
  action: FactAction
  /** Change domain: where to. */
  domain?: DomainId
  /** Change kind: to what. */
  kind?: WrittenKind
  /** Add or change owner: who, by name. */
  person?: string
  patches: Record<string, Partial<Fact>>
  remove: string[]
  /** Publish: the drafts that go to their domain's owners as suggestions, leaving the list. */
  suggest?: string[]
  entry: LogEntry
}

/**
 * How this workspace signs people in: the person picker (a demo, or development), or the company's
 * OpenID Connect provider, by its name, with the address that starts a sign-in. With it, what the
 * sign-in page says of the install: whether it is the invented demo, and the label naming it
 * (FOOTNOTE_PROFILE_LABEL), null when none is set.
 */
export type SignInMethod = { demo: boolean; profileLabel: string | null } & (
  | {
      kind: 'picker'
      /**
       * Nobody is in the workspace yet: an install on its own data, before its first visit. The
       * page then asks the first person who they are, and they become its admin.
       */
      first: boolean
    }
  | { kind: 'oidc'; name: string; start: string }
)

/** Someone the picker offers, and whether they are an admin. */
export type SignInChoice = { name: string; admin: boolean }

/** Who the first person of a workspace says they are, and what the workspace is called. */
export type FirstPerson = { name: string; email: string; workspace: string }

/** What an open invite's link says on the sign-in screen: the domains by name, read signed out. */
export type InviteNote = { email: string; admin: boolean; domains: string[] }

/**
 * What inviting did: a link for each address invited (sent to them by whoever invites, while
 * Footnote sends no email), and each address left out, with why.
 */
export type Invited = {
  links: { email: string; link: string }[]
  skipped: { email: string; why: 'member' | 'pending' | 'removed' }[]
}

export interface FootnoteApi {
  // Session and workspace
  getSession: () => Promise<Session>
  /** How people sign in here. Needs no session. */
  getSignInMethod: () => Promise<SignInMethod>
  /** What an invite link's token opens, or null for a link that opens no invite. Needs no session. */
  readInvite: (input: { token: string }) => Promise<InviteNote | null>
  /** The people the picker offers, in its order. Needs no session. */
  listSignInPeople: () => Promise<SignInChoice[]>
  /** Signs in as one of them. */
  signIn: (input: { name: string }) => Promise<Session>
  /**
   * The first person of a workspace with nobody in it says who they are and names it: they are
   * its admin and signed in. Refused once someone is there.
   */
  setUpWorkspace: (input: FirstPerson) => Promise<Session>
  signOut: () => Promise<void>
  getWorkspace: () => Promise<Workspace>
  getVocabulary: () => Promise<Vocabulary>
  /** What someone did lately: the context they checked. */
  getActivity: (input: { name: string }) => Promise<Activity[]>
  setAbout: (input: { text: string }) => Promise<void>
  /**
   * Write a first version for me: About our business drafted from the domains, metrics and
   * definitions, for the editor to show. Nothing is saved.
   */
  draftAbout: () => Promise<{ text: string }>
  completeSetupStep: (input: { step: string }) => Promise<void>

  // Domains and people
  updateDomain: (input: {
    id: DomainId
    name?: string
    owners?: string[]
    text?: string
  }) => Promise<void>
  /** A new domain; its id is made from the name. */
  addDomain: (input: { name: string; owners: string[]; text?: string }) => Promise<{ id: DomainId }>
  removeDomain: (input: { id: DomainId }) => Promise<void>
  /** Makes a member an owner of a domain, or not. A domain always keeps one owner: `last` refuses. */
  setOwner: (input: {
    id: string
    domain: DomainId
    own: boolean
  }) => Promise<{ done: true } | { done: false; last: true }>
  /** Makes a member an admin, or a member. */
  setAdmin: (input: { id: string; admin: boolean }) => Promise<void>
  /** Invites people by address: a member or an admin, owners of the chosen domains from the start. */
  invite: (input: { emails: string[]; admin: boolean; owns: DomainId[] }) => Promise<Invited>
  /** Sends an invite again, by its id: a new link, and the old one stops working. */
  resendInvite: (input: { id: string }) => Promise<{ link: string }>
  /** Takes back an invite, by its id: its link stops working. Undo invites them again. */
  revokeInvite: (input: { id: string }) => Promise<Undoable>
  /**
   * Removes a member, by their id, unless they own a domain alone: those domains come back
   * instead, to hand over first.
   */
  removePerson: (input: {
    id: string
  }) => Promise<({ removed: true } & Undoable) | { removed: false; alone: DomainId[] }>

  // The library
  getLibrary: () => Promise<Library>
  /** Search everywhere: what the words find, a few of each. Nothing for words that are only spaces. */
  searchAll: (input: { q: string }) => Promise<SearchHits>
  /**
   * The "Applies to" picker's search (FR-107), on the server: a dimension can hold thousands of
   * values, so nothing loads them all. No words: the person's recent terms. Words: a few metrics
   * and, per dimension, the dimension itself, how many values match and the first few. Inside one
   * `dimension` (`dim:campaign`): a page of its values from `cursor`.
   */
  searchScope: (input: ScopeSearchInput) => Promise<ScopeSearch>
  /** The Context page's list: every item, drafts included. */
  contextPage: () => Promise<Fact[]>
  /** A context item's page; null for an unknown id. */
  itemPage: (input: { id: string }) => Promise<ItemPage | null>
  /**
   * The person's own draft as it is now, with its session: what the editor reads every few
   * seconds while the draft is open (Route 1). Null once it is no draft of theirs any more.
   */
  draftNow: (input: { id: string }) => Promise<Fact | null>
  /** An item's versions, newest first. */
  getItemHistory: (input: { id: string }) => Promise<Version[]>
  /**
   * Two versions of an item, by the numbers its history gives them (`from` as before, `to` as
   * after), as History compares them; null when either made no version of its own.
   */
  compareVersions: (input: { id: string; from: number; to: number }) => Promise<VersionPair | null>
  /** What an agent can follow from here: `id` names an item or a definition as a mention does. */
  getRelated: (input: { id: string }) => Promise<Related>
  /**
   * Brings the words of an earlier version (`v`, as its history numbers it) back as a new draft,
   * for an owner of its domain or an admin. What agents get does not change until it is published.
   */
  restoreAsDraft: (input: { id: string; v: number }) => Promise<{ id: string }>
  /** The person opened an item. */
  markViewed: (input: { id: string }) => Promise<void>
  /** Changes some of an item's fields in place, as its owner: a check that it is still true. */
  editItem: (input: { id: string; patch: Partial<Fact> }) => Promise<void>
  /**
   * Publishes an item as its owner: changes to an existing item, or a new one, which gets its id.
   * `relations` says how it relates to each live item it overlaps, by that item's id, as the
   * owner answered in the editor. `gap` is the Nothing written yet card it answers.
   */
  saveItem: (input: {
    fact: Fact
    isNew: boolean
    relations?: Record<string, Relation>
    gap?: string
  }) => Promise<{ id: string } & MovedCheckDates>
  /**
   * Save as draft (FR-139): the words kept as the person's own draft, which only they can see and
   * agents don't get, to finish later. `fact` is a new item or a change to a published one; `gap`
   * is the Nothing written yet card it was written for. Its id is the draft's.
   */
  saveDraft: (input: { fact: Fact; isNew: boolean; gap?: string }) => Promise<{ id: string }>
  /**
   * The person's own draft saved as they type (Route 1): the fields where `fact` differs from
   * `before`, what the editor last read or saved, over the `revision` it was read at. Once their
   * agent changed the draft since, nothing is saved ('conflict'): the editor reads it again and
   * merges. Answers the draft's new revision.
   */
  autosaveDraft: (input: { fact: Fact; before: Fact; revision: number }) => Promise<{
    revision: number
  }>
  /**
   * Try it in the editor (FR-108): what agents get for the draft's own topic, or `question`, today
   * and with the draft published, how many questions agents asked this week would get it, and the
   * saved questions it touches. No model, and nothing is kept. `isNew` as Save as draft has it.
   */
  tryDraft: (input: { fact: Fact; isNew: boolean; question?: string }) => Promise<DraftTry>
  /** Deletes every draft of someone who left, unread, and says how many (FR-139). */
  clearLeftDrafts: (input: { id: string }) => Promise<{ deleted: number }>
  /** A draft made from pasted text or a link: every field filled in, for the writer to check. */
  draftFromText: (input: { text: string }) => Promise<Fact>
  /**
   * Keeps what the editor holds as the person's own draft, for writing help to write in: as Save
   * as draft does, and its history says it started in writing help. Refused while writing help is
   * not there to ask. Its id is the draft's.
   */
  startWritingHelp: (input: { fact: Fact; isNew: boolean; gap?: string }) => Promise<{
    id: string
  }>
  /**
   * One turn of writing help on the person's own draft (Route 3): it changes the draft's fields
   * and never sends it. `turns` are the chat's earlier turns, which only the browser keeps. Given
   * `live`, what it is doing and each field it writes as it goes, and its `signal` stops it.
   */
  writingHelp: (input: {
    draftId: string
    message: string
    turns?: { said: string; reply: string }[]
    live?: HelpLive
  }) => Promise<HelpReply>
  /**
   * Changes many items at once, with its line in History. It acts on every row it can; `failed`
   * names the rows a failure left unchanged, to try again, and `skipped` the drafts a Publish left
   * alone because the service's checks refused them, each with why. `already` names the drafts a
   * Publish found published already (by an earlier press): done, not failed, with nothing to undo.
   */
  applyBulk: (
    input: BulkChange,
  ) => Promise<
    { done: string[]; failed: string[]; skipped?: Skip[]; already?: string[] } & Undoable &
      MovedCheckDates
  >
  /**
   * A suggestion sent from the editor to the owners: `fact` is the version it suggests. It waits,
   * visibly, until they decide. `gap` is the Nothing written yet card it answers, as for `saveItem`.
   * `published`: the person may publish it by now, so the service did at once, and `id` is the item.
   */
  sendSuggestion: (input: {
    sent: Omit<Sent, 'id'>
    fact: Fact
    gap?: string
  }) => Promise<{ id: string; published: boolean } & MovedCheckDates>
  withdrawSuggestion: (input: { id: string }) => Promise<void>
  /** Takes back exactly what one write changed, and nothing done since. */
  undo: (input: { token: string }) => Promise<void>

  // Conflicts (FR-220): two items an owner said disagree, read side by side and settled with a reason.
  /** The pairs the person may read, most asked first; `mine`: one of the two is in a domain they own. */
  conflicts: (input: { whose: 'mine' | 'all' }) => Promise<ConflictRow[]>
  /** One pair, holder first, in either order of ids; null when the two no longer disagree. */
  conflict: (input: { holderId: string; otherId: string }) => Promise<Conflict | null>
  /** Keeps one (the other is archived), keeps both, or removes the flag, with a reason. */
  settleConflict: (
    input: SettleConflict,
  ) => Promise<Undoable & MovedCheckDates & { decision: ConflictDecision }>
  /** Suggests to an item's owners that it is archived, with a reason; it waits in their Inbox (FR-112). */
  suggestArchiving: (input: { id: string; reason: string }) => Promise<void>

  // Comments and reactions, by what they hang on. Agents never read any of it.
  getComments: () => Promise<Comments>
  postComment: (input: {
    subject: Subject
    content: JSONContent
    parentId?: string
    /** The note a suggestion was returned with. */
    returned?: boolean
    /** On a suggestion, the line or field of its source a new thread hangs on. */
    anchor?: CommentAnchor
  }) => Promise<{ id: string }>
  /**
   * Resolves a thread on a line or a field of a suggestion, or opens it again: anyone who may read
   * the suggestion may. It never holds Publish.
   */
  resolveComment: (input: { subject: Subject; id: string; resolved: boolean }) => Promise<void>
  reactToComment: (input: { subject: Subject; id: string; emoji: ReactionEmoji }) => Promise<void>
  reactToSubject: (input: { subject: Subject; emoji: ReactionEmoji }) => Promise<void>
  editComment: (input: { subject: Subject; id: string; content: JSONContent }) => Promise<void>
  removeComment: (input: { subject: Subject; id: string }) => Promise<void>
  /**
   * The person takes back their suggestion to archive with a comment of theirs on it, while it
   * waits, or takes the mark back (`withdrew: false`). Its owners then close it or archive anyway.
   */
  withdrawWithComment: (input: { subject: Subject; id: string; withdrew: boolean }) => Promise<void>
  /** The person opened the thread: a new reply's marker goes. */
  markThreadSeen: (input: { subject: Subject }) => Promise<void>
  /** The person read the comments that mention them there: their Inbox marker goes. */
  markMentionSeen: (input: { subject: Subject }) => Promise<void>

  // Definitions: synced metrics and dimensions, and the terms and synonyms written here
  getDefinitions: () => Promise<Definition[]>
  /** The Definitions page's list. */
  definitionsPage: () => Promise<Definition[]>
  /** A definition's versions, newest first: a term's edits, a synced one's changes from its tool. */
  getDefinitionHistory: (input: { name: string }) => Promise<Version[]>
  /** A definition's page; null for an unknown name. */
  definitionPage: (input: { name: string }) => Promise<Definition | null>
  /**
   * Chooses what a family of metrics means, by an owner of its domain or an admin: worked out from
   * its variants again, or words written for the family. `revision` is the meaning's as the
   * person read it.
   */
  setFamilyMeaning: (input: {
    name: string
    choice: FamilyMeaningChoice
    words?: string
    revision: number
  }) => Promise<void>
  /**
   * Picks the variant Ask reads when a question names none of a family's values, by its name, or
   * none (`member: null`), by an owner of its domain or an admin. `revision` is the pick's as the
   * person read it.
   */
  setFamilyUsual: (input: {
    name: string
    member: string | null
    revision: number
  }) => Promise<void>
  /**
   * Splits a family back into its metrics, each a metric of its own under the name it has, by an
   * owner of its domain or an admin; never one its tool declares. The context items about it keep
   * reaching agents through each, and need a recheck from their owners.
   */
  splitFamily: (input: { name: string }) => Promise<{ metrics: string[]; items: number }>
  /**
   * Makes a split family one family again, of the metrics it had (Undo, and later too), or metrics
   * kept separate when they were published one family, by an owner of its domain or an admin.
   */
  joinFamily: (input: { name: string }) => Promise<void>
  /** The families split back into their metrics and the metrics kept separate, newest first. */
  getKeptApart: () => Promise<KeptApart[]>
  /**
   * What agents asked that nothing is written for, as Context by time marks it: each open gap the
   * person may see, with its topic and the last day agents asked. Never a question or who asked.
   */
  getAskedMarks: () => Promise<AskedMarks>
  /**
   * Adds values to a dimension, by its name: one, or a pasted list. An owner of its domain or an
   * admin publishes them at once; anyone else's wait for one on the Names card.
   */
  addValues: (input: { dimension: string; values: WrittenValueInput[] }) => Promise<AddValuesResult>
  /**
   * A dimension's values that wait for an owner, by its name: the ones the person added, and the
   * ones the person may publish. Nobody else sees them.
   */
  getWaitingValues: (input: { dimension: string }) => Promise<WaitingValues['values']>
  /**
   * A page of a dimension's values, by its key (`dim:campaign`): the ones some words find, or the
   * ones context names, most named first, or the rest, A to Z. The whole list is never read.
   */
  getValuePage: (input: ValuePageInput) => Promise<ValuePage>
  /**
   * The values of a dimension, by its key, live or waiting, that hold a word or a code of values
   * being written: what they may not repeat.
   */
  getHeldValues: (input: HeldValuesInput) => Promise<HeldValues['values']>
  /** Publishes waiting values and leaves others out, by suggestion, on the dimension's page. */
  decideValues: (input: DecideValues) => Promise<DecideValuesResult>
  /**
   * Changes a value's name, other names or codes, by an owner of its domain or an admin: a live
   * one, by key, is published at once; a waiting one, by suggestion, is changed where it waits.
   */
  changeValue: (input: ChangeValueInput) => Promise<ChangeValueResult>
  /**
   * Merges a value into another of its dimension, by key: its words become the other's other
   * names, and the context items that apply to it apply to the other.
   */
  mergeValues: (input: MergeValues) => Promise<MergeValuesResult>
  /** Saves a term; a renamed one replaces the old entry. Synced definitions are never saved here. */
  saveTerm: (input: { previous?: string; term: Definition }) => Promise<void>
  /** Another name for a definition, refused when the word already means something. */
  addSynonym: (input: {
    target: string
    word: string
  }) => Promise<{ ok: true; created: boolean } | Exclude<SynonymCheck, { ok: true }>>
  /** Removes a synonym: the term only existed to point at its definition. */
  removeTerm: (input: { name: string }) => Promise<Undoable>
  /** Deletes terms, with the synonyms that only pointed at them, and says so in Settings, Advanced. */
  deleteTerms: (input: { names: string[]; entry: LogEntry }) => Promise<Undoable>
  moveTerms: (input: { names: string[]; domain: DomainId }) => Promise<Undoable>

  // The Inbox and the review
  getInbox: () => Promise<Inbox>
  /** The Inbox page's own read. */
  inboxPage: () => Promise<Inbox>
  getReviews: () => Promise<Review[]>
  /** The person opened these cards. */
  markOpened: (input: { ids: string[] }) => Promise<void>
  /** The person read this suggestion in the review. */
  markReviewed: (input: { id: string }) => Promise<void>
  /** A decision on a card in the Inbox, with the change it makes to its item, if any. */
  decideCard: (input: { card: string; outcome: string; patch?: Partial<Fact> }) => Promise<Undoable>
  /** The names a read made that the person may accept (FR-141). */
  getNames: () => Promise<NamesRead>
  /** Accepts names as one edition, and leaves others out. */
  decideNames: (input: DecideNamesInput) => Promise<NamesDecision>
  /** A card closed without a decision of its own (a report that is not a problem). */
  completeCard: (input: { card: string; outcome: string }) => Promise<Undoable>
  /**
   * Puts cards in Later until a moment, the start of the day the person picked, only for them
   * (FR-623): it decides nothing. A card there already takes the new day. Undo takes it back.
   */
  putLater: (input: { cards: string[]; until: string }) => Promise<Undoable>
  /** Brings cards back from Later now. Undo puts them away again until their day. */
  bringBack: (input: { cards: string[] }) => Promise<Undoable>
  /**
   * Publishes a suggestion. `relations` says how it relates to each live item it overlaps, by that
   * item's id: Publish needs an answer for every one, and each answer acts on its own item only.
   * `saveQuestion` also saves a Nothing written yet draft's question.
   */
  publishReview: (input: {
    id: string
    relations?: Record<string, Relation>
    saveQuestion?: boolean
  }) => Promise<Undoable & MovedCheckDates>
  /** Publishes the ready suggestions the person has read, each as one Publish would. */
  publishReviews: (input: { ids: string[] }) => Promise<Undoable & MovedCheckDates>
  /** Archives the item a retirement suggests archiving. */
  archiveReview: (input: { id: string }) => Promise<Undoable>
  /**
   * Closes a suggestion to archive: nothing changes. One its sender withdrew needs no reason; any
   * other is closed with the owner's reason.
   */
  closeReview: (input: { id: string; reason?: string }) => Promise<Undoable>
  /** Returns a suggestion with a note, which becomes the first comment. */
  returnReview: (input: { id: string; note: JSONContent }) => Promise<Undoable>

  // Ask
  /**
   * What a question is read as, the way get_context reads it, with no model: a metric, and the
   * values it names of any dimension.
   */
  readQuestion: (input: { question: string }) => Promise<{ metric: string; values: string[] }>
  /**
   * The answer Ask gives: from checked context, the way an agent gets it, with its state. Given
   * `live`, the look-up's events as it runs (what it found, the engine's answer, each sentence of
   * a model's words), and its `signal` stops it.
   */
  ask: (input: AskInput, live?: AskLive) => Promise<Answer>
  /** What agents asked about most this week, each topic with the state Ask gives it now. */
  askedThisWeek: () => Promise<AskedWeek>
  /** The curated example questions, one for each state an answer can have. */
  getAskExamples: () => Promise<Example[]>
  /** The person's chats under Ask, newest first. */
  listChats: () => Promise<Thread[]>
  /** A chat, new, or with its finished answers of Ask's loop to keep with it in the browser. */
  saveChat: (input: { id: string; question: string; answers?: Answer[] }) => Promise<void>
  renameChat: (input: { id: string; title: string }) => Promise<void>
  deleteChat: (input: { id: string }) => Promise<Undoable>
  /**
   * Tells the owners what is wrong with an answer, with the person's name (FR-622): the question,
   * the part (a source's item id, or `answer` for the answer's wording, filed on its first source),
   * what is wrong and, optionally, the right words and a link. Nothing else of the chat is sent.
   * The right words for a source are its summary as the person would write it: they wait as a
   * suggestion on it too, whose id comes back as `suggestion`.
   */
  reportAnswer: (input: {
    question: string
    part: string
    sources: string[]
    what: string
    correction?: string
    link?: string
  }) => Promise<{ id: string; suggestion?: string }>
  /** The person's own reports from Ask, newest first, each with what the owners did after it. */
  getMyReports: () => Promise<SentReport[]>
  /**
   * Shares a chat as a link (FR-721): a copy of each turn's question, what Ask read, its state, its
   * words and its sources by id, under the person's name, for 90 days. No figure is ever sent.
   */
  shareChat: (input: ShareChatInput) => Promise<MyShare>
  /** Whether chats may be shared now, and the person's own live links, newest first. */
  getChatShares: () => Promise<MyShares>
  /** A shared chat as the person signed in opens it, each source as they may read it. */
  getSharedChat: (input: { id: string }) => Promise<SharedChat>
  /** Stops the person's own links: each copy is deleted. */
  stopSharing: (input: { ids: string[] }) => Promise<void>
  /**
   * Marks an answer of Ask good or wrong (FR-712), with the metrics it read, for its domain: only
   * the verdict, the domain and the hour are kept, never who rated. The id it gives back is the
   * only way to that rating: the page holds it, in memory, to take the rating back.
   */
  rateAnswer: (input: {
    verdict: 'helpful' | 'wrong'
    metrics: string[]
  }) => Promise<{ id: string }>
  /** Takes back the rating with this id; false when it is already gone. */
  takeBackRating: (input: { id: string }) => Promise<{ taken: boolean }>
  /**
   * Tells the owners that nothing is written about what an answer of Ask was about (decision 7 of
   * the chat audit): the report of kind missing agents file, as a gap on the subject's topic, with
   * its metrics and values by id (`metric:orders`, `value:market/poland`) and its days. It names
   * no one and sends no words of the question; the owners see it in their Inbox. With `word`, a
   * word Ask's reads found nothing under, it is sent alone and reaches the admins (Tell an admin).
   */
  tellOwner: (input: { about: string[]; dates?: string; word?: string }) => Promise<{ id: string }>

  // Observability: what agents asked and how it was answered, as scopes and counts only
  /**
   * An Observability page's own read for a view: `section` is the page (overview, questions, and
   * so on), with its range, and a domain or a kind of agent. Every count is as the reader may see
   * it: a count under 5 is null, and none gives a hidden one away (FR-614).
   */
  observabilityPage: (input: ObsPageInput) => Promise<ObsData>
  /**
   * Overview's filter, its first step: every dimension, the most asked about in the range first,
   * each counted over the topics that pass every other filter, from shown counts alone (FR-614).
   */
  obsDimensions: (input: ObsFilterView) => Promise<ObsDimensionList>
  /**
   * Its second step: a dimension's values asked about in the range, 50 a page, the most asked
   * first or A to Z; or, with no dimension, the words (2 letters or more) in every dimension.
   */
  obsValues: (input: ObsValuesInput) => Promise<ObsValueList>
  /**
   * An admin pins dimensions on Overview for the whole workspace: a facet each, listed first in
   * the filter. A change of the setting `observability.pinned_dimensions`, with its reason, which
   * the history log keeps.
   */
  pinDimensions: (input: { pinned: string[]; reason: string }) => Promise<void>
  /** The views people saved on Questions, beyond the five every workspace starts with. */
  getSavedViews: () => Promise<SavedView[]>
  saveView: (input: { name: string; filters: Filters }) => Promise<{ id: string }>
  removeView: (input: { id: string }) => Promise<void>
  /** A topic run again, step by step, on what agents get now or got before the last publish. */
  replayTopic: (input: { topic: string; when: When }) => Promise<Replay | null>

  // Alerts: rules that raise Inbox cards
  getAlerts: () => Promise<Alerts>
  /**
   * What the rules raised, a page at a time, newest first: of one rule, or of all, after the raise
   * `after` names (a page's `next`). Each page says how many raised in all and by each rule.
   */
  getRaised: (input: { rule?: RuleId; after?: string; domain?: DomainId }) => Promise<RaisedPage>
  /** An admin turns a rule on or off for everyone. */
  setAlertRule: (input: { id: RuleId; on: boolean }) => Promise<void>
  /** An owner mutes a rule for their domains: its cards stop reaching them, not anyone else. */
  muteAlert: (input: { id: RuleId; domains: DomainId[]; muted: boolean }) => Promise<void>
  setAlertThreshold: (input: { id: RuleId; value: string }) => Promise<void>

  // Settings, integrations and agents
  getSettings: () => Promise<Settings>
  /** Switches one tool agents call on or off, for every agent. */
  setTool: (input: { name: string; on: boolean }) => Promise<void>
  /**
   * Pauses sharing, or lets it go on: every agent at once (`all`), or one domain at a time
   * (`domain`, null for none). It acts at once and is logged.
   */
  setPause: (input: { all: boolean } | { domain: DomainId | null }) => Promise<void>
  /**
   * A key with a name, for a bot or a scheduled job that can't sign in: shown this once, and kept
   * only as its digest. It reads context and gives feedback, names no person, and is listed on
   * Connected agents by its name until it is revoked. Admins only.
   */
  createAccessKey: (input: { name: string }) => Promise<{ key: string }>
  /** Renames an access key; the history log keeps both names. Admins only. */
  renameAccessKey: (input: { id: string; name: string }) => Promise<void>
  /** Settings, Advanced's own read. */
  advancedPage: () => Promise<Advanced>
  /**
   * Settings, Hosting's own read: what the person who hosts the app set where it runs, read
   * only, each listed variable's value and whether it is set; a secret only whether it is set.
   * Admins only.
   */
  hostingPage: () => Promise<HostingValue[]>
  /** Turns answer tests that run on their own on or off, at the version read. */
  setAutomaticRuns: (input: { on: boolean; version: number }) => Promise<void>
  /** Turns reading the links people paste on or off, at the version read. Admins only. */
  setLinkReading: (input: { on: boolean; version: number }) => Promise<void>
  /** Turns sharing Ask chats as links on or off, at the version read. Admins only. */
  setChatSharing: (input: { on: boolean; version: number }) => Promise<void>
  /** Turns writing help on or off, at the version read. Admins only. */
  setWritingHelp: (input: { on: boolean; version: number }) => Promise<void>
  /** Sets the hosts links are never read on, at the version read. Admins only. */
  setNeverReadHosts: (input: { hosts: string[]; version: number }) => Promise<void>
  /**
   * Checks the history log's hash chain end to end: whether it is whole, and how many entries it
   * checked when the binding counts them (null when it doesn't).
   */
  checkHistory: () => Promise<{ whole: boolean; entries: number | null }>
  /** The history log as a file, oldest first. */
  exportHistory: () => Promise<Exported>
  /** What agents get now, every context item and term, as one file for a backup or a move. */
  exportContext: () => Promise<Exported>
  /**
   * The connect flow's form, by the address's id: a connected tool's settings to change (its
   * page's id), or a tool of the catalog to connect anew; null for neither, or for a tool whoever
   * runs the server connected, whose settings are theirs.
   */
  connectForm: (input: { id: string }) => Promise<ConnectForm | null>
  /**
   * Test connection: the tool's check with the form's settings, and what it may read. It keeps
   * nothing and changes nothing; to change a tool connected, a secret left empty is the stored one.
   */
  testIntegration: (
    input: { connector: string; source?: string } & ConnectValues,
  ) => Promise<ConnectTest>
  /**
   * Test connection on a definitions tool's page: the tool as it is saved, set up in the app or by
   * whoever runs the server, checked and read once. It keeps nothing and changes nothing.
   */
  checkIntegration: (input: { id: string }) => Promise<ConnectTest>
  /**
   * Connects a tool with the form's settings, what was chosen to read with each one's domain, and
   * why (kept in the history log). Nothing is published by a read.
   */
  connectIntegration: (
    input: {
      connector: string
      chosen: ConnectChoice[]
      /** A definitions tool reads every view; false, only those chosen. */
      readsAll: boolean
      reason: string
    } & ConnectValues,
  ) => Promise<ConnectedSource>
  /**
   * Change settings of a connected tool, on the revision its form read; a secret left empty stays.
   * A change that stops reading views live items rely on needs `acceptLeftOut`, once whoever
   * changes it has seen them (`integrationLeftOut`).
   */
  changeIntegration: (
    input: {
      id: string
      revision: number
      chosen: ConnectChoice[]
      readsAll: boolean
      acceptLeftOut?: boolean
      reason: string
    } & ConnectValues,
  ) => Promise<void>
  /**
   * What a connected definitions tool would stop reading with these views, and the live items
   * that rely on it. It changes nothing.
   */
  integrationLeftOut: (input: {
    id: string
    readsAll: boolean
    views: string[]
  }) => Promise<LeftOutView>
  /**
   * Disconnects a tool, by its page's id: it is read no more and its secrets are forgotten; a
   * content tool's open suggestions are withdrawn. What it read, and what owners published, stays.
   */
  disconnectIntegration: (input: { id: string }) => Promise<void>
  /** Settings › Integrations: the tools connected, each with how it is, and what can be connected. */
  integrationsPage: () => Promise<IntegrationsView>
  /** One connected tool's page, by its id; null for none connected by that id. */
  integrationPage: (input: { id: string }) => Promise<SourcePage | null>
  /** Read again: the tool is read now, whatever its schedule; its page says Reading until it is. */
  readIntegration: (input: { id: string }) => Promise<void>
  /** Pauses reading a tool, or lets it go on; what was published stays as it is. */
  pauseIntegration: (input: { id: string; paused: boolean }) => Promise<void>
  /**
   * The agents, by name, the last used first (FR-420): an admin sees every agent, anyone else the
   * apps they signed in with.
   */
  listAgentConnections: () => Promise<Connected[]>
  /**
   * Switches one tool on or off for one agent. It acts at the agent's next request and never widens
   * what a person allowed; an access key never gets the draft tools. Admins only.
   */
  setAgentTool: (input: { id: string; tool: AgentToolName; on: boolean }) => Promise<void>
  /** Ends an agent at once: every connection of an app, or an access key. Anyone their own apps. */
  revokeAgent: (input: { id: string }) => Promise<void>
  /**
   * Publishing without review (FR-421): whether an admin switched it on for the workspace, and how
   * many policies are on. Admins only.
   */
  getAutoPublish: () => Promise<AutoPublish>
  /** An admin switches it on or off for the workspace. Off ends every policy at once. */
  setAutoPublish: (input: { on: boolean }) => Promise<{ ended: number }>
  /**
   * One domain's policies, whether the workspace allows them, whether the signed-in person may set
   * one there, and the apps that suggested to it lately.
   */
  getDomainPolicies: (input: { domain: DomainId }) => Promise<DomainPolicies>
  /**
   * An owner of the domain lets one app publish low-risk new items there without
   * review, as their own decision, up to a daily cap. It replaces the app's policy there.
   */
  setAgentPolicy: (input: {
    agentId: string
    domain: DomainId
    perDay: number
    reason: string
  }) => Promise<Policy>
  /**
   * Turns a policy off at once. Whoever set it, an owner of the domain, an admin and the person the
   * agent works for may. `from` says where, for the history log.
   */
  endAgentPolicy: (input: { id: string; from: 'agents' | 'domain' }) => Promise<void>
  /**
   * Whether an agent signed in since a wait began (`since`, ms): the live line asks every few
   * seconds. Connected names the agent as it reported itself.
   */
  checkConnect: (input: {
    since: number
    agent: string
  }) => Promise<{ state: 'waiting' | 'connected' | 'declined'; agent?: string }>
  /** The live line's state a review address shows (the mock's ?connect=); null otherwise. */
  getConnectReview: () => Promise<LivePhase | null>
  /**
   * An agent's sign-in that this browser started, for the consent page (FR-403): which agent asks
   * and what it may do. Null once it was answered, ran out, or was started in another browser.
   */
  getConnectRequest: (input: { id: string }) => Promise<ConnectRequest | null>
  /** The person's answer on the consent page: where the browser goes back to the agent. */
  answerConnectRequest: (input: { id: string; allow: boolean }) => Promise<{ redirectTo: string }>

  // Ask someone who knows
  /**
   * The link of a Nothing written yet or a Needs a recheck card ("gap:<id>", "check:<item>"), for
   * its owner to paste: the same link copied on a new day after the first time.
   */
  copyQuestionLink: (input: { card: string }) => Promise<QuestionLink>
  /** The one question a link asks, for anyone signed in who has it. */
  getQuestion: (input: { id: string }) => Promise<Question>
  /** The person's answer, as themselves: a suggestion for a gap, an answer for a check. */
  answerQuestion: (input: AnswerQuestion) => Promise<{ proposalId: string | null }>

  // Saved questions
  getSavedQuestions: () => Promise<SavedQuestion[]>
  /** Where the check of every saved question stands. */
  getSavedCheck: () => Promise<SavedCheck>
  /**
   * Check now: every saved question the person manages, or one domain's, answered again on what
   * agents get, with no model; it publishes nothing. While it runs, getSavedCheck counts how far it
   * got. Gives back how many it checked.
   */
  checkSavedQuestions: (input: { domain?: DomainId }) => Promise<{ checked: number }>
  saveQuestion: (input: {
    question: Omit<SavedQuestion, 'result' | 'why' | 'when' | 'id'>
    /** The items it should answer from; left out, every item it answers from now. */
    from?: string[]
    /** Where it is saved from: an answer in Ask (the default), a Nothing written yet draft, or typed in Quality. */
    origin?: 'ask' | 'gap' | 'typed'
  }) => Promise<{ id: string } & Undoable>
  removeSavedQuestion: (input: { id: string }) => Promise<void>
  /** Keep the new answer: what it says now becomes what it should say. */
  keepNewAnswer: (input: { id: string }) => Promise<Undoable>
}

/** Every method of `FootnoteApi`, once. The compiler checks the list is complete. */
export const footnoteApiMethods = [
  'getSession',
  'getSignInMethod',
  'readInvite',
  'listSignInPeople',
  'signIn',
  'setUpWorkspace',
  'signOut',
  'getWorkspace',
  'getVocabulary',
  'getActivity',
  'setAbout',
  'draftAbout',
  'completeSetupStep',
  'updateDomain',
  'addDomain',
  'removeDomain',
  'setOwner',
  'setAdmin',
  'invite',
  'resendInvite',
  'revokeInvite',
  'removePerson',
  'getLibrary',
  'searchAll',
  'searchScope',
  'contextPage',
  'itemPage',
  'draftNow',
  'getItemHistory',
  'compareVersions',
  'getRelated',
  'restoreAsDraft',
  'markViewed',
  'editItem',
  'draftFromText',
  'startWritingHelp',
  'writingHelp',
  'saveItem',
  'saveDraft',
  'autosaveDraft',
  'tryDraft',
  'clearLeftDrafts',
  'applyBulk',
  'sendSuggestion',
  'withdrawSuggestion',
  'undo',
  'conflicts',
  'conflict',
  'settleConflict',
  'suggestArchiving',
  'getComments',
  'postComment',
  'reactToComment',
  'reactToSubject',
  'editComment',
  'removeComment',
  'withdrawWithComment',
  'resolveComment',
  'markThreadSeen',
  'markMentionSeen',
  'getDefinitions',
  'definitionsPage',
  'definitionPage',
  'getDefinitionHistory',
  'setFamilyMeaning',
  'setFamilyUsual',
  'splitFamily',
  'joinFamily',
  'getKeptApart',
  'getAskedMarks',
  'addValues',
  'getWaitingValues',
  'getValuePage',
  'getHeldValues',
  'decideValues',
  'changeValue',
  'mergeValues',
  'saveTerm',
  'addSynonym',
  'removeTerm',
  'deleteTerms',
  'moveTerms',
  'getInbox',
  'inboxPage',
  'getReviews',
  'markOpened',
  'markReviewed',
  'decideCard',
  'getNames',
  'decideNames',
  'completeCard',
  'putLater',
  'bringBack',
  'publishReview',
  'publishReviews',
  'archiveReview',
  'closeReview',
  'returnReview',
  'readQuestion',
  'ask',
  'askedThisWeek',
  'getAskExamples',
  'listChats',
  'saveChat',
  'renameChat',
  'deleteChat',
  'reportAnswer',
  'getMyReports',
  'shareChat',
  'getChatShares',
  'getSharedChat',
  'stopSharing',
  'rateAnswer',
  'takeBackRating',
  'tellOwner',
  'observabilityPage',
  'obsDimensions',
  'obsValues',
  'pinDimensions',
  'replayTopic',
  'getSavedViews',
  'saveView',
  'removeView',
  'getAlerts',
  'getRaised',
  'setAlertRule',
  'muteAlert',
  'setAlertThreshold',
  'getSettings',
  'setTool',
  'setPause',
  'createAccessKey',
  'renameAccessKey',
  'advancedPage',
  'hostingPage',
  'setAutomaticRuns',
  'setLinkReading',
  'setChatSharing',
  'setWritingHelp',
  'setNeverReadHosts',
  'checkHistory',
  'exportHistory',
  'exportContext',
  'connectForm',
  'testIntegration',
  'checkIntegration',
  'connectIntegration',
  'changeIntegration',
  'integrationLeftOut',
  'disconnectIntegration',
  'integrationsPage',
  'integrationPage',
  'readIntegration',
  'pauseIntegration',
  'listAgentConnections',
  'setAgentTool',
  'revokeAgent',
  'getAutoPublish',
  'setAutoPublish',
  'getDomainPolicies',
  'setAgentPolicy',
  'endAgentPolicy',
  'checkConnect',
  'getConnectReview',
  'getConnectRequest',
  'answerConnectRequest',
  'copyQuestionLink',
  'getQuestion',
  'answerQuestion',
  'getSavedQuestions',
  'getSavedCheck',
  'checkSavedQuestions',
  'saveQuestion',
  'removeSavedQuestion',
  'keepNewAnswer',
] as const satisfies readonly (keyof FootnoteApi)[]

type Missing = Exclude<keyof FootnoteApi, (typeof footnoteApiMethods)[number]>
/** Fails to compile while a method of FootnoteApi is not in the list above. */
const complete: [Missing] extends [never] ? true : Missing = true
void complete

export type FootnoteApiMethod = (typeof footnoteApiMethods)[number]

/** The reads: every other method of `FootnoteApi` is a write. */
export const readMethods = [
  'getSession',
  'listSignInPeople',
  'getWorkspace',
  'getVocabulary',
  'getActivity',
  'getSignInMethod',
  'readInvite',
  'getLibrary',
  'searchAll',
  'searchScope',
  'contextPage',
  'itemPage',
  'draftNow',
  'conflicts',
  'conflict',
  'getItemHistory',
  'compareVersions',
  'getRelated',
  'draftFromText',
  'tryDraft',
  'getComments',
  'getDefinitions',
  'definitionsPage',
  'definitionPage',
  'getDefinitionHistory',
  'getKeptApart',
  'getAskedMarks',
  'getWaitingValues',
  'getValuePage',
  'getHeldValues',
  'getInbox',
  'inboxPage',
  'getReviews',
  'getNames',
  'getSavedQuestions',
  'getSavedCheck',
  'getAlerts',
  'getRaised',
  'getSavedViews',
  'readQuestion',
  'ask',
  'getAskExamples',
  'askedThisWeek',
  'listChats',
  'getMyReports',
  'getChatShares',
  'getSharedChat',
  'getSettings',
  'advancedPage',
  'hostingPage',
  'integrationsPage',
  'integrationPage',
  'connectForm',
  'testIntegration',
  'checkIntegration',
  'integrationLeftOut',
  'listAgentConnections',
  'getAutoPublish',
  'getDomainPolicies',
  'checkConnect',
  'getConnectReview',
  'getConnectRequest',
  'getQuestion',
  'observabilityPage',
  'obsDimensions',
  'obsValues',
  'replayTopic',
] as const satisfies readonly FootnoteApiMethod[]

/**
 * The reads a screen's loading state shows (Loadable, or the skeleton of Overview's filter and its
 * facets for a dimension's values). Only these wait or fail for a page in the mock's scenarios;
 * the shared reads every screen needs (the session, the workspace, the library) load once, before
 * the app is drawn.
 */
export const pageReads = [
  'askedThisWeek',
  'contextPage',
  'itemPage',
  'conflicts',
  'conflict',
  'definitionsPage',
  'definitionPage',
  'getDefinitionHistory',
  'inboxPage',
  'observabilityPage',
  'obsValues',
  'advancedPage',
  'hostingPage',
  'integrationsPage',
  'integrationPage',
  'connectForm',
] as const satisfies readonly FootnoteApiMethod[]

export type PageRead = (typeof pageReads)[number]

export const isPageRead = (method: string): method is PageRead =>
  (pageReads as readonly string[]).includes(method)
