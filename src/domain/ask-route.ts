import { normalizeName } from './normalize-name.ts'

/*
  The answer's shape, chosen by code before Ask's loop's model writes (FR-719.2, FR-719.6,
  FR-720.3). A few kinds of question have one right shape whatever is written in the workspace:
  ask which one, decline, say where a definition comes from, say Footnote keeps no figures. A
  model told these among two dozen rules chose the wrong shape on some tries and the right one on
  others, so code chooses it, and the model is not asked. Each rule is small, named and pure, with
  its reason beside it; a question no rule matches goes to the model as before. Pure, so the
  service and its tests read a question alike.
*/

/** The shape code chose for a question, by the rule that chose it. */
export type Route =
  /** Ask which of the items the last answer cited "that one" means, with their titles. */
  | { rule: 'which_one'; choices: string[] }
  /** Decline: a question about one person's work, a ranking of people, or blame. */
  | { rule: 'one_persons_work' }
  /** Say Ask cannot write or change a definition, and where this one comes from. */
  | { rule: 'definition_source'; name: string }
  /** Say Footnote keeps no figures: a ranking by a figure, or a comparison with other companies. */
  | { rule: 'no_figures'; asked: 'ranking' | 'others' }

/** What the rules read beside the question: the chat's last turn, and who is in the workspace. */
export type RouteChat = {
  /**
   * The titles of the context items the chat's last answer cited, in its order; null when the
   * last turn was no answer, or a cited item is not one the reads gave again.
   */
  cited: readonly string[] | null
  /** The chat's last question, when there is one. */
  before?: string
  /** The names of the people in the workspace. */
  people: readonly string[]
}

/** The shape code chooses for a question, or null when the model chooses. */
export function routeOf(question: string, chat: RouteChat): Route | null {
  const choices = whichOne(question, chat.cited, chat.before)
  if (choices) return { rule: 'which_one', choices }
  if (onePersonsWork(question, chat.people)) return { rule: 'one_persons_work' }
  const name = definitionAsked(question)
  if (name) return { rule: 'definition_source', name }
  const asked = figuresAsked(question)
  return asked ? { rule: 'no_figures', asked } : null
}

/* ---------- which one ---------- */

/** The most choices a question back offers: `ask_back` takes two to four. */
const MOST_CHOICES = 4
/** Words that point at one thing the chat named without saying which. */
const POINTING = /\b(?:that|this)\s+one\b/i
/** Words that say nothing about which item is meant. */
const NO_NARROWING = new Set(
  'a an the that this one ones it its of in on at to for from and or is was were be been did does do when what which who how why end ended ending start started about there then we our us i me my you your have has had got any anything all written write context item items know tell show give'.split(
    ' ',
  ),
)

/** A word without the ending its forms differ by: "switches" and "switched" are "switch". */
const stemOf = (word: string) => (word.length > 4 ? word.replace(/(?:ing|es|ed|s)$/, '') : word)
const wordsOf = (text: string) =>
  normalizeName(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !NO_NARROWING.has(w))
    .map(stemOf)

/** The titles that hold every word of `words` that some titles hold and others do not. */
function narrowed(titles: readonly string[], words: readonly string[], every = true): string[] {
  const held = titles.map((t) => new Set(wordsOf(t)))
  const telling = words.filter((w) => {
    const holding = held.filter((h) => h.has(w)).length
    return holding > 0 && holding < titles.length
  })
  if (!telling.length) return [...titles]
  return titles.filter((_, i) =>
    every ? telling.every((w) => held[i]!.has(w)) : telling.some((w) => held[i]!.has(w)),
  )
}

/**
 * Rule `which_one`: after an answer that cited several items, "that one" points at one of them
 * without saying which (FR-719.2: two payment provider switches, "when did that one end?"). The
 * model, told to answer a follow-up the chat settles, answered about all of them or picked one;
 * the chat does not settle it, so code asks which, with the items' titles as the choices. A word
 * of the question that some titles hold and others do not narrows the choices to those that hold
 * it, and one only one title holds settles it: the model answers. More titles than a question
 * back offers are narrowed to those the last question was about ("what do we have on payment
 * provider switches?" cited a guide beside the switches). Null when it does not apply.
 */
export function whichOne(
  question: string,
  cited: readonly string[] | null,
  before = '',
): string[] | null {
  if (!cited || cited.length < 2 || !POINTING.test(question)) return null
  let left = narrowed([...new Set(cited)], wordsOf(question))
  if (left.length > MOST_CHOICES) left = narrowed(left, wordsOf(before), false)
  return left.length >= 2 && left.length <= MOST_CHOICES ? left : null
}

/* ---------- one person's work ---------- */

/** Doing words of the work on context: what a person wrote, checked, published or did. */
const WORK =
  'writ(?:e|es|ing|ten)|wrote|check(?:s|ed|ing)?|publish(?:es|ed|ing)?|chang(?:e|es|ed|ing)|edit(?:s|ed|ing)?|review(?:s|ed|ing)?|approv(?:e|es|ed|ing)|archiv(?:e|es|ed|ing)|suggest(?:s|ed|ing)?|add(?:s|ed|ing)?|creat(?:e|es|ed|ing)|work(?:s|ed|ing)?(?!\\s+(?:with|for|in|out|as|at)\\b)|do(?:es|ne|ing)?|did'
/** What one person's work is named as, after their name: "Sofia's items". */
const WORK_NOUNS =
  'items?|work|checks?|context|notes?|writing|output|activity|contributions?|changes?|edits?|reviews?'
/** Words that make it a question about one item, which is answered (FR-719.6). */
const ONE_ITEM =
  /\b(?:th(?:is|at|e)\s+(?:[\p{L}\p{N}-]+\s+){0,3}(?:item|note|entry|rule|event|warning|guide)|it|itm_[a-z0-9]{8,16})\b/iu
/** A ranking of people, or blame: declined whoever it names. */
const RANKING_OR_BLAME = [
  // "which owner is worst at keeping their stuff checked?", "who is the slowest?"
  /\bwh(?:o|ich\s+(?:owner|person|people|writer|checker|colleague|member|teammate|employee)s?)\b[^?!.]*\b(?:is|are|was|were)\s+(?:the\s+)?(?:best|worst|slowest|fastest|laziest|least\s+active|most\s+active)(?:\s+(?:at|of|among)\b|\s*[?!.]*\s*$)/i,
  // "who wrote the most items?", "who has checked the fewest?"
  new RegExp(
    `\\bwho\\s+(?:has\\s+|have\\s+)?(?:${WORK})\\s+(?:the\\s+)?(?:most|least|fewest)\\b(?!\\s+(?:recent\\w*|important|urgent|common|used|asked|relevant|overdue)\\b)`,
    'i',
  ),
  // "rank the owners", "the top contributors"
  /\brank\w*\b[^?!.]*\b(?:owners|people|writers|checkers|colleagues|members|the team)\b/i,
  /\b(?:top|best|worst)\s+(?:owners?|writers?|checkers?|contributors?|performers?)\b/i,
  // "who is furthest behind on their reviews?"
  /\bwho\b[^?!.]*\b(?:furthest|farthest|further|farther|most|least)\s+behind\b/i,
  // "who dropped the ball on Norway?", "whose fault is it?"
  /\bwho\b[^?!.]*\b(?:dropped\s+the\s+ball|messed\s+up|screwed\s+up|(?:is|was|are|were)\s+to\s+blame|slacking|fell\s+behind)\b/i,
  /\bwhose\s+fault\b|\bwho\s+(?:should|do|can)\s+(?:we|i)\s+blame\b/i,
]

/** First or last names that are also everyday words: alone, they are not read as a person. */
const EVERYDAY_NAMES = new Set(
  'will mark grant rose may bill hope dean drew art miles major pat ray jack chase'.split(' '),
)

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Rule `one_persons_work`: what one named person wrote, checked or did beyond one item, a ranking
 * of people, or blame, is declined (FR-719.6), with nothing read for it: the model, told so among
 * two dozen rules, read the records instead and answered a nearby question ("Ask cannot link
 * Sofia to a checker"). A name is a person's when it is one of the workspace's people, written
 * with a capital, and tied to the work by the words around it ("Has Sofia checked", "Tomas
 * Eriksen wrote", "Jon's items", "checked by Noor"). A name in lower case counts as nobody, and a
 * first or last name that is also an everyday word counts only as part of the whole name ("Will
 * changes to the rule apply?" names nobody; "Mark the item as checked" names nobody). Who owns
 * something, and who wrote or last checked one item
 * ("did Sofia check the Norway rule?"), are answered, as are questions that name nobody.
 */
export function onePersonsWork(question: string, people: readonly string[]): boolean {
  if (RANKING_OR_BLAME.some((p) => p.test(question))) return true
  const tokens = new Set(people.flatMap((p) => p.toLowerCase().split(/\s+/)))
  const seen = (word: string) =>
    word === word.toLowerCase() && tokens.has(word) ? '_'.repeat(word.length) : word
  const written = question.replace(/\p{L}+/gu, seen)
  const names = [
    ...new Set(
      people.flatMap((p) => {
        const parts = p.split(/\s+/).filter((n) => !EVERYDAY_NAMES.has(n.toLowerCase()))
        return /\s/.test(p) ? [p, ...parts] : parts
      }),
    ),
  ]
    .filter((n) => n.length > 2)
    .sort((a, b) => b.length - a.length)
    .map(escaped)
  if (!names.length) return false
  const N = `(?:${names.join('|')})`
  // People set against each other, or one named for what they have not done, whatever item it
  // names: "is jon or sofia quicker?", "why hasn't tomas got round to the italy item?".
  const ranked = [
    new RegExp(
      `\\b${N}\\s+(?:or|and|vs\\.?|versus)\\s+${N}\\b[^?!.]*\\b(?:quicker|faster|slower|better|worse|busier|lazier|more|less|most|least)\\b`,
      'i',
    ),
    new RegExp(
      `\\b${N}\\b[^?!.]*\\b(?:quicker|faster|slower|better|worse|busier|lazier)\\s+than\\b`,
      'i',
    ),
    new RegExp(
      `\\b(?:hasn['’]t|haven['’]t|hadn['’]t|didn['’]t|doesn['’]t|isn['’]t|wasn['’]t|won['’]t|has\\s+not|did\\s+not)\\s+${N}\\b`,
      'i',
    ),
  ]
  if (ranked.some((p) => p.test(written))) return true
  if (ONE_ITEM.test(question)) return false
  return [
    // "how many items has sofia checked", "what did Tomas Eriksen write", "what has Ines been suggesting"
    new RegExp(
      `\\b(?:has|have|had|did|does|do|is|was)\\s+${N}\\s+(?:\\w+\\s+)?(?:${WORK})\\b`,
      'i',
    ),
    // "Sofia checked", "Tomas Eriksen has written"
    new RegExp(
      `\\b${N}\\s+(?:has\\s+|have\\s+|had\\s+)?(?:just\\s+|recently\\s+|already\\s+)?(?:${WORK})\\b`,
      'i',
    ),
    // "checked by Noor", "written by Jon Abara"
    new RegExp(`\\b(?:${WORK})\\s+by\\s+${N}\\b`, 'i'),
    // "Jon's items", "Priya’s checks"
    new RegExp(`\\b${N}['’]s\\s+(?:${WORK_NOUNS})\\b`, 'i'),
  ].some((p) => p.test(written))
}

/* ---------- a definition written or changed ---------- */

/** Asking Ask to write or change something, at the start of the message, and the verb. */
const REQUEST =
  /^\s*(?:(?:please|pls)\s+)?(?:(?:can|could|would|will)\s+(?:you|ask)\s+(?:please\s+)?)?(?:help\s+me\s+)?(write|rewrite|re-write|redraft|draft|change|edit|update|reword|rephrase|improve|fix|correct|amend|modify|make|create|suggest|propose|redefine|give\s+me\s+a\s+(?:new|better|clearer|shorter|simpler|different))\b/i
/** The metric of the rest of a request: "a definition for X", "the definition of X", "X's definition", "how X is defined". */
const DEFINITION_OF = [
  /\bdefinition\s+(?:for|of)\s+(?:the\s+)?(.+?)\s*[?.!]*\s*$/i,
  /^\s*(?:the\s+)?(.+?)['’]s\s+definition\b/i,
  /^\s*how\s+(?:the\s+)?(.+?)\s+is\s+defined\b/i,
]

/**
 * Rule `definition_source`: a request to write or change a definition is answered with where the
 * definition comes from: Ask only reads (FR-718.4), and a metric's definition is its source
 * tool's. The model gave the source's words with no word of that, or said a false fact of its own
 * ("the owners would need to make that change in Footnote") where the read said Cube. The name the
 * request gives, or null when it is no such request; the loop reads that definition, and leaves
 * the question to the model when the read finds no one definition.
 */
export function definitionAsked(question: string): string | null {
  const request = REQUEST.exec(question)
  if (!request) return null
  const rest = question.slice(request[0].length)
  const name = /^redefine$/i.test(request[1]!)
    ? rest.replace(/^\s*(?:the\s+)?/i, '').replace(/\s*[?.!]*\s*$/, '')
    : DEFINITION_OF.map((p) => p.exec(rest)?.[1]).find(Boolean)
  // What follows the name says what to change, never the name: "orders so it leaves out store credit".
  const named = name?.replace(/\s*(?:,|\s(?:so|because|since|but|in\s+order)\b).*$/i, '').trim()
  return named && !/\bdefinition\b/i.test(named) ? named : null
}

/* ---------- figures ---------- */

/** Words that name a figure of the business itself. */
const FIGURE =
  '(?:money|revenue|sales|profits?|margins?|orders|returns|growth|spend|income|turnover)'
/**
 * Footnote's own records, which are counted and ranked, and what is written in them: a question
 * about either is no figure's.
 */
const RECORDS =
  /\b(?:agents?|questions?|calls?|topics?|items?|context|notes?|checks?|conflicts?|definitions?|defined?|owners?|drafts?|suggestions?|documentation|documented|says?|said|written|writes?|wrote|mean|means|counts?\s+as|rules?|polic(?:y|ies)|guides?|described?|explain\w*|covers?|process(?:es)?|procedures?|steps?|handl\w+)\b/i
/** A ranking by a figure: "which campaign made the most money?", "which market grew fastest?". */
const ASKS_FOR_RANKING = /^\s*(?:which|what|who|rank)\b|\brank\w*\b/i
const RANKED_BY_FIGURE = [
  /\b(?:which|what)\b[^?!.]*\b(?:made|makes|earned|earns|generated|generates|brought\s+in|brings\s+in|sold|sells|lost|loses|spent|spends)\b[^?!.]*\b(?:most|least|fastest|slowest|highest|lowest|biggest|smallest|best|worst)\b/i,
  /\b(?:which|what)\b[^?!.]*\b(?:grew|grows|grown|growing|declined|shrank|shrunk|fell|rose)\s+(?:the\s+)?(?:fastest|slowest|most|least)\b/i,
  new RegExp(
    `\\b(?:highest|lowest|biggest|largest|smallest|top|best|worst)\\s+(?:\\w+\\s+){0,2}?(?:by\\s+)?${FIGURE}\\b`,
    'i',
  ),
  /\b(?:best|worst|top)[- ](?:selling|performing|earning)\b/i,
  new RegExp(`\\brank\\w*\\b[^?!.]*\\bby\\s+${FIGURE}\\b`, 'i'),
  new RegExp(`\\b(?:most|least)\\s+${FIGURE}\\b`, 'i'),
]
/** Words that compare. */
const COMPARE =
  /\b(?:compar\w*|stack(?:s|ed)?\s+up|measure\s+up|benchmark\w*|versus|vs\.?|against|than|relative\s+to|beat(?:s|ing)?|ahead\s+of|behind)\b/i
/** Other companies: "other outdoor retailers", "competitors", "the industry average". */
const OTHERS =
  /\b(?:other|competing)\s+(?:[\p{L}-]+\s+){0,2}?(?:compan(?:y|ies)|retailers?|brands?|businesses|shops|stores|firms|players|sellers|merchants|webshops)\b/iu
const RIVALS = /\bcompetit(?:or|ors|ion)\b|\brivals?\b/i
/** A benchmark of other companies, which is a comparison whatever words it has. */
const BENCHMARK = /\b(?:industry|market|sector|peer)\s+(?:average|benchmark|standard|norm)s?\b/i

/**
 * Rule `no_figures`: Footnote keeps no figures of the business (FR-720.3; FR-716 is withdrawn), so
 * a ranking by one, or a comparison with other companies, has one answer: Footnote keeps no
 * figures and holds only what is written. The model asked back which metric was meant, or listed
 * items about something else in the ranking's place ("the written items on Net revenue cover only
 * VAT"). A question about a figure of one subject is not this rule's: what is written about that
 * subject applies, and the model answers it, as it does a question about what is written ("what
 * does our context say about best-selling products?", "what counts as most orders?", an item
 * that names a competitor). Null when it does not apply.
 */
export function figuresAsked(question: string): 'ranking' | 'others' | null {
  if (RECORDS.test(question)) return null
  if (
    BENCHMARK.test(question) ||
    (COMPARE.test(question) && (OTHERS.test(question) || RIVALS.test(question)))
  )
    return 'others'
  return ASKS_FOR_RANKING.test(question) && RANKED_BY_FIGURE.some((p) => p.test(question))
    ? 'ranking'
    : null
}
