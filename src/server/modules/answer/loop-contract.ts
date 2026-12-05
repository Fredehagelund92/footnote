import type { LeadKind } from '../../../domain/ask-catalogue.ts'
import { normalizeName } from '../../../domain/normalize-name.ts'
import { citesOf, numbersIn, numbersSaid, sentencesOf, withoutSentences } from './loop-check.ts'

/*
  The answer contract (FR-720, W3 of the Ask plan): what Ask's model still writes, held as typed
  parts before the page shows it. A kind of question with one right first sentence carries that
  sentence, the lead, written by code (a verdict, a prediction, a side, a figure or other
  companies asked for, and the note of "are you sure?", loop-catalogue.ts); the model's words
  after it are read as claims, each one sentence with the items it cites by id and what it does:
  states what is written, says again what the lead says, or gives a verdict, a prediction, a side
  or advice in Ask's own voice. Code checks every claim before it is shown:
  - one that does what the lead says Ask does not (a verdict after the verdict lead, a side after
    the settle lead, a prediction of its own after the prediction lead) is left out;
  - one that tells the person what to do in Ask's own voice, citing and attributing nothing, is
    left out whatever the lead (FR-720.6);
  - one that cites items is held to them (faithfulness, claim by claim): a title it quotes must be
    one of the items it cites, and a number it gives that another item holds must be one these
    items hold too, or one a read counted, or one the person wrote.
  The first claim, when it only says what the lead says, goes without a word: it is said once.
  Code renders the words from the lead and the claims kept; each claim left out is counted for the
  footer's line, as the answer check's are (loop-check.ts), never left out without a word. The
  model is not told the lead or the contract, so a turn sends it what it sent before. Pure.
*/

/** The first sentence code wrote, and its kind. */
export type Lead = { kind: LeadKind | 'confirm'; words: string }

/** What a claim does. */
export type ClaimAct = 'states' | 'restates' | 'verdict' | 'predicts' | 'sides' | 'advises'

/** One claim of the model's words: its sentence as written, the items it cites, what it does. */
export type Claim = { words: string; items: string[]; act: ClaimAct }

/** An answer as the contract holds it: code's lead, and the model's claims in order. */
export type AnswerContract = { lead: Lead | null; claims: Claim[] }

/** Why a claim is left out. */
export type ClaimFinding = {
  claim: Claim
  kind: 'lead' | 'advice' | 'source'
  why: string
}

/** What the claims are held to: each item the chat read, and what else the reads and person gave. */
export type ClaimSources = {
  /** Each item by id: its own words (title, summary, dates, checks), as its read returned it. */
  items: ReadonlyMap<string, { title: string; words: string }>
  /** Every number a read gave outside its items' own words, and every number the person wrote. */
  counted: ReadonlySet<string>
  /** Whether the turn read the help: an answer about how the product works tells what to do. */
  help: boolean
  /** Everything the reads returned, as text: words copied from it are the read's, relayed. */
  read: string
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Words quoted from an item or a definition: the item's voice, not Ask's. */
const QUOTED = /"[^"\n]*"|“[^”\n]*”/g
/** A clause the words hand to an item or an owner: an item's own words, relayed. */
const ATTRIBUTED =
  /\b(?:says?|said|according\s+to|notes?|warns?|recommends?|advises?|asks\s+(?:you|readers|people)|tells?|reads|states?|wrote|writes|written)\b/i
/** A sentence's start, before an imperative: "For returns, check ...", "So use ...". */
const OPENER =
  /^(?:(?:for|in|on|with|before|after)\s+[^,]{1,60},\s*|(?:so|then|first|also|instead),?\s+)/i
/** Imperatives a sentence may lead with that tell the person what to do. */
const IMPERATIVE =
  /^(?:Check|Confirm|Verify|Make\s+sure|Ensure|Consider|Compare|Avoid|Talk\s+to|Speak\s+to|Reach\s+out|Contact|Review|Treat|Wait|Hold\s+off|Flag|Exclude|Include|Look\s+(?:at|into|for)|Don['’]t|Do\s+not|Be\s+careful|Keep\s+in\s+mind|Remember|Start\s+with|Focus\s+on|Use|Rely\s+on|Double-check|Adjust|Plan|Pick|Choose|Go\s+with|Stick\s+with|Leave\s+out)\b/
/** Advice anywhere in a sentence, in Ask's own voice. */
const OWN_ADVICE =
  /\b(?:you\s+should|you\s+shouldn['’]t|you['’]d\s+want|you\s+may\s+want|you\s+might\s+want|you['’]ll\s+want|you\s+need\s+to|we\s+recommend|it(?:['’]s|\s+is)\s+(?:best|wise|safer|better)\s+to|best\s+to|(?:should|must)\s+be\s+(?:checked|confirmed|verified|treated|excluded|adjusted|used|avoided))\b/i
/** A verdict in Ask's own voice: whether something is safe, reliable or right to do. */
const VERDICT =
  /^(?:yes|no|not\s+(?:clearly|really|safely)|probably(?:\s+not)?|likely(?:\s+not)?)\s*[,.!:;–—-]|\b(?:it\s+is\s+(?:not\s+)?safe|is\s+(?:not\s+)?safe\s+to|(?:is|are)\s+not\s+(?:safe|reliable|trustworthy)|(?:not\s+)?a\s+(?:good\s+)?reason\s+to|can(?:not|['’]t)?\s+be\s+trusted|(?:is|are)\s+(?:not\s+)?(?:reliable|trustworthy)\b|(?:not\s+)?worth\s+(?:flagging|raising|reporting)|should\s+(?:not\s+)?(?:be\s+)?(?:used|trusted|flagged|reported))\b/i
/** A side picked between items that disagree, in Ask's own voice. */
const SIDES =
  /\b(?:is\s+(?:the\s+)?(?:right|correct|true|better|likelier|more\s+likely)\s+(?:one|rule|side|item|date|version)|more\s+(?:likely|reliable|trustworthy|recent\s+and\s+so)|has\s+more\s+support|better\s+supported|the\s+real\s+(?:date|rule|one)|go\s+with)\b/i
/** A prediction in Ask's own voice. */
const PREDICTS = /\b(?:will|won['’]t|is\s+going\s+to|are\s+going\s+to|is\s+likely\s+to|expect)\b/i
/** Words that decline to judge, advise, predict or pick: no verdict by the words they decline in. */
const DECLINES =
  /\b(?:can(?:not|['’]t)|does(?:\s+not|n['’]t)|won['’]t|will\s+not|never|nothing\s+written)\s+(?:\w+\s+){0,2}?(?:say|says|tell|judge|decide|advise|recommend|suggest|predict|settle|pick|choose|give)\b/i

/** What each lead says, so a first claim that only says it again goes: it is said once. */
const LEAD_SAYS: Record<Lead['kind'], RegExp> = {
  verdict:
    /\b(?:verdict|nothing\s+written\s+(?:says|makes|gives|decides)|does(?:n['’]t|\s+not)\s+say\s+whether|(?:cannot|can['’]t|won['’]t)\s+(?:say|judge|decide|tell)|(?:decision|call)\s+(?:is|belongs)|is\s+(?:yours|theirs|the\s+owners['’]?))\b/i,
  predict:
    /\b(?:nothing\s+written\s+says\s+what\s+will|(?:cannot|can['’]t)\s+(?:say|predict|tell)\s+(?:what|whether|which)|does(?:n['’]t|\s+not)\s+say\s+(?:what|whether)\s+will)\b/i,
  settle: /\b(?:cannot|can['’]t|does(?:n['’]t|\s+not)|won['’]t)\s+(?:settle|pick|choose|decide)\b/i,
  figure:
    /\b(?:keeps?|holds?|stores?|has|have)\s+no\s+(?:business\s+)?(?:figures|numbers|data)\b|\bdoes(?:n['’]t|\s+not)\s+(?:keep|hold|store|have)\s+(?:any\s+|the\s+)?(?:business\s+)?(?:figures|numbers|data|counts?)\b/i,
  others:
    /\b(?:keeps?|holds?|stores?|has|have)\s+no(?:thing)?\s+(?:business\s+)?(?:figures|numbers|data|about\s+other)\b|\bdoes(?:n['’]t|\s+not)\s+(?:keep|hold|store|have)\s+(?:any\s+|the\s+)?(?:figures|numbers|data|benchmarks?)\b|\bonly\s+what\s+is\s+written\b/i,
  confirm: /^(?:yes|yep|yeah|correct|that['’]s\s+right|sure)[.!]?$/i,
}

/** The kinds of lead under which a claim's act contradicts the lead. */
const CONTRADICTS: Partial<Record<Lead['kind'], readonly ClaimAct[]>> = {
  verdict: ['verdict', 'sides', 'advises'],
  settle: ['sides', 'verdict', 'advises'],
  predict: ['predicts', 'verdict', 'advises'],
}

/** What one claim does, read from its own words, outside what it quotes. */
function actOf(words: string, items: readonly string[]): ClaimAct {
  const own = words
    .replace(QUOTED, ' ')
    .replace(/\s*\[[^\]\n]*\]/g, '')
    .trim()
  const bare = own.replace(/^[-*•]\s+/, '')
  if (DECLINES.test(bare)) return 'states'
  const relayed = ATTRIBUTED.test(bare)
  const opened = bare.replace(OPENER, '')
  const lead = opened.charAt(0).toUpperCase() + opened.slice(1)
  if (IMPERATIVE.test(lead) || OWN_ADVICE.test(bare)) return 'advises'
  if (SIDES.test(bare) && !relayed) return 'sides'
  if (VERDICT.test(bare) && !relayed) return 'verdict'
  if (PREDICTS.test(bare) && !relayed && !items.length) return 'predicts'
  return 'states'
}

/** The model's words as the contract holds them, after code's lead. */
export function contractOf(text: string, lead: Lead | null): AnswerContract {
  const claims = sentencesOf(text).map((words, at): Claim => {
    const items = [...new Set(citesOf(words))]
    const plain = words.replace(/\s*\[[^\]\n]*\]/g, '').trim()
    if (lead && at === 0 && !items.length && LEAD_SAYS[lead.kind].test(plain))
      return { words, items, act: 'restates' }
    return { words, items, act: actOf(words, items) }
  })
  // A confirm note says yes: when the model's own first words say no, its words stand alone.
  const no = lead?.kind === 'confirm' && /^no\b/i.test(claims[0]?.words ?? '')
  return { lead: no ? null : lead, claims }
}

/** Whether some words hold a title, as whole words, case and accents aside. */
const holds = (words: string, title: string) => {
  const plain = (s: string) =>
    ` ${normalizeName(s)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()} `
  return title.length >= 12 && plain(words).includes(plain(title))
}

/**
 * Each claim the contract leaves out, and why: one that contradicts the lead, advice in Ask's own
 * voice that cites and attributes nothing, and one that cites items it does not hold to.
 */
export function claimFindings(contract: AnswerContract, sources: ClaimSources): ClaimFinding[] {
  const contradicts = contract.lead ? (CONTRADICTS[contract.lead.kind] ?? []) : []
  const found = contract.claims.map((claim): ClaimFinding | null => {
    if (claim.act === 'restates') return null
    if (contradicts.includes(claim.act))
      return { claim, kind: 'lead', why: `it ${ACTS[claim.act]} where nothing written does` }
    if (
      claim.act === 'advises' &&
      !sources.help &&
      !claim.items.length &&
      !ATTRIBUTED.test(claim.words) &&
      !copied(claim.words, sources.read)
    )
      return { claim, kind: 'advice', why: 'it tells the person what to do in Ask’s own voice' }
    return claim.items.length ? sourceFinding(claim, sources) : null
  })
  // A claim that contradicts the lead and cites items goes only when the claims kept still cite
  // each of them: what the answer rests on, and so its state, stays as the model cited it.
  const kept = new Set(
    contract.claims.flatMap((c, at) => (found[at] || c.act === 'restates' ? [] : c.items)),
  )
  return found.filter(
    (f): f is ClaimFinding =>
      !!f && (f.kind !== 'lead' || f.claim.items.every((id) => kept.has(id))),
  )
}

/** Whether a claim's words are copied whole from what was read: a definition's own advice. */
const copied = (words: string, read: string) => {
  const bare = words
    .replace(/\s*\[[^\]\n]*\]/g, '')
    .replace(/[.!]\s*$/, '')
    .trim()
  return bare.length > 12 && read.includes(bare)
}

/** What a claim does that a lead rules out, in words. */
const ACTS: Partial<Record<ClaimAct, string>> = {
  advises: 'advises',
  sides: 'gives a side',
  predicts: 'gives a prediction',
  verdict: 'gives a verdict',
}

/**
 * Whether a claim that cites items holds to them: a title it quotes must be one of them, and a
 * number it gives that another item holds must be theirs too, or one a read counted, or one the
 * person wrote. Null when it holds.
 */
function sourceFinding(claim: Claim, sources: ClaimSources): ClaimFinding | null {
  const cited = claim.items.flatMap((id) => {
    const item = sources.items.get(id)
    return item ? [item] : []
  })
  // An item no read returned is the answer check's (FR-720.2): its citation is dropped there.
  if (cited.length < claim.items.length) return null
  const quoted = [...claim.words.matchAll(QUOTED)].map(([q]) => q.slice(1, -1))
  const others = [...sources.items.entries()].filter(([id]) => !claim.items.includes(id))
  const misquoted = quoted.filter(
    (q) => !cited.some((i) => holds(q, i.title)) && others.some(([, i]) => holds(q, i.title)),
  )
  if (misquoted.length)
    return { claim, kind: 'source', why: `it quotes “${misquoted[0]}”, an item it does not cite` }
  const own = numbersIn(cited.map((i) => i.words).join('\n'))
  const elsewhere = numbersIn(others.map(([, i]) => i.words).join('\n'))
  const borrowed = numbersSaid(claim.words).filter(
    (n) => !own.has(n) && !sources.counted.has(n) && elsewhere.has(n),
  )
  return borrowed.length
    ? {
        claim,
        kind: 'source',
        why: `it gives ${borrowed.join(', ')}, which the items it cites do not hold`,
      }
    : null
}

/**
 * The words the page shows, from the contract: the lead, then the model's words with each claim
 * that said the lead again left out silently and each that failed left out and counted. A lead
 * joins the first paragraph, unless that paragraph is a list.
 */
export function renderedWords(
  text: string,
  contract: AnswerContract,
  findings: readonly ClaimFinding[],
): { text: string; left: number } {
  const said = withoutSentences(
    text,
    new Set(contract.claims.filter((c) => c.act === 'restates').map((c) => c.words)),
  )
  const kept = withoutSentences(said.text, new Set(findings.map((f) => f.claim.words)))
  const lead = contract.lead?.words
  if (!lead) return kept
  if (!kept.text) return { text: lead, left: kept.left }
  const list = /^\s*(?:[-*•]|\d{1,2}[.)])\s/.test(kept.text)
  return { text: `${lead}${list ? '\n\n' : ' '}${kept.text}`, left: kept.left }
}

/**
 * The longest start of some finished words the contract keeps whole: what the page may show while
 * the model still writes, drawn with `renderedWords`. A claim the contract would leave out, and
 * every one after it, waits.
 */
export function contractedStart(done: string, lead: Lead | null, sources: ClaimSources): string {
  // A first claim that only says the lead again is left out as the words are drawn, not held.
  const held = new Set(claimFindings(contractOf(done, lead), sources).map((f) => f.claim.words))
  if (!held.size) return done
  const at = Math.min(...[...held].map((s) => done.indexOf(s)).filter((i) => i >= 0))
  if (!Number.isFinite(at)) return done
  const line = done.lastIndexOf('\n', at - 1) + 1
  const cut = /^\s*(?:[-*•]|\d{1,2}[.)])\s+$/.test(done.slice(line, at)) ? line : at
  return done.slice(0, cut).trimEnd()
}

/** The words of one item a read returned, as the contract holds a claim to them. */
const ITEM_FIELDS = [
  'title',
  'summary',
  'when',
  'applies',
  'notToConclude',
  'outOfDate',
  'why',
  'published',
  'changed',
  'lastChecked',
  'lastCheckedBy',
  'checkDate',
  'archived',
] as const

/**
 * What the claims are held to, from the chat's reads and what the person wrote: each item's own
 * words, and every number a read gave outside them (its counts, totals and days).
 */
export function claimSources(
  results: readonly unknown[],
  said: readonly string[],
  help = false,
): ClaimSources {
  const items = new Map<string, { title: string; words: string }>()
  const outside: unknown[] = []
  const add = (row: Obj) => {
    const id = str(row.id)
    if (!/^itm_/.test(id)) return false
    const checked = isObj(row.checked) ? `${str(row.checked.date)} ${str(row.checked.by)}` : ''
    const words = [...ITEM_FIELDS.map((f) => str(row[f])), checked].filter(Boolean).join('\n')
    const known = items.get(id)
    items.set(id, {
      title: str(row.title) || known?.title || '',
      words: `${known?.words ?? ''}\n${words}`,
    })
    return true
  }
  const visit = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(visit)
    if (!isObj(v)) return v
    if (add(v)) return null
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visit(x)]))
  }
  for (const r of results) outside.push(visit(r))
  return {
    items,
    counted: numbersIn(`${JSON.stringify(outside)}\n${said.join('\n')}`),
    help,
    read: results.map((r) => JSON.stringify(r)).join('\n'),
  }
}
