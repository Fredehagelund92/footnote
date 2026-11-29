import * as z from 'zod/mini'

/**
 * The app's addresses and their search params, one schema per place (routes/). Every param is
 * optional, so an address carries only what someone chose. A value a page does not know is dropped
 * instead of failing the page. The router merges what a schema returns
 * over the raw params, so a dropped key comes back as `undefined` and its raw value never reaches
 * a page.
 */
function lenient<S extends z.ZodMiniObject>(schema: S) {
  return (raw: Record<string, unknown>): z.output<S> => {
    const result = z.safeParse(schema, raw)
    let parsed: Record<string, unknown>
    if (result.success) parsed = result.data
    else {
      const invalid = new Set(result.error.issues.map((issue) => String(issue.path[0])))
      parsed = z.parse(
        schema,
        Object.fromEntries(Object.entries(raw).filter(([key]) => !invalid.has(key))),
      )
    }
    const dropped = Object.fromEntries(
      Object.keys(schema.def.shape)
        .filter((key) => key in raw && !(key in parsed))
        .map((key) => [key, undefined]),
    )
    return { ...dropped, ...parsed } as z.output<S>
  }
}

const text = z.optional(z.string())
const digits = z.optional(z.string().check(z.regex(/^\d+$/)))
const oneOf = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.optional(z.enum(values))

/** Any address, the documentation and sign-in too: the theme for a screenshot, a demo world, an overlay. */
export const rootSearch = lenient(
  z.object({
    theme: oneOf(['dark', 'light']),
    demo: oneOf(['setup', 'done', 'week', 'last']),
    open: oneOf(['palette', 'connect', 'shortcuts', 'report', 'search']),
  }),
)

/**
 * Every page inside the app: the dock and what its peeks show, the review flags that put a page in
 * a state (?state=, ?slow=1, ?bulk=fail) and the menus and popovers that open from a link.
 */
export const shellSearch = lenient(
  z.object({
    dock: z.optional(
      z
        .string()
        .check(
          z.regex(
            /^(review|context|def|family|ask|try|write|topic|share|report|where|conflict|always|asked)(\..+)?$/,
          ),
        ),
    ),
    flag: text,
    // A family's quick view opened from a search that found it by this variant's name.
    variant: text,
    ptab: oneOf(['overview', 'steps', 'warnings']),
    when: text,
    wn: digits,
    state: text,
    slow: oneOf(['1']),
    statehelp: oneOf(['1']),
    menu: oneOf(['help']),
    done: digits,
    connect: text,
    bulk: oneOf(['fail']),
    publish: oneOf(['fail']),
  }),
)

/** An agent's sign-in waiting for the person's answer: the id the login server put in the address. */
export const connectApproveSearch = lenient(
  z.object({ request: z.optional(z.string().check(z.regex(/^[A-Za-z0-9_-]{43}$/))) }),
)

export const inboxSearch = lenient(
  z.object({
    tab: oneOf(['all']),
    card: text,
    // The Names card's part: its families to group, or its single names (?show=families).
    show: oneOf(['families', 'names']),
    decide: oneOf(['fail']),
    // Going through the cards one by one: the run's token; its cards are kept in the browser.
    run: z.optional(z.string().check(z.regex(/^[a-z0-9]{1,16}$/))),
  }),
)

export const askSearch = lenient(
  z.object({ example: text, chat: text, n: text, setup: text, q: text }),
)

/** A list's sort: its key and, against the key's own way, the direction. */
const sorting = { sort: text, dir: oneOf(['asc', 'desc']) }

/**
 * The Context list as it is shown, so a link, a reload and Back give the same list: its filters
 * (comma lists, as `domain=sales,finance`), search words, sort, group and archived items shown.
 */
export const contextSearch = lenient(
  z.object({
    domain: text,
    status: text,
    kind: text,
    show: oneOf(['conflicts']),
    q: text,
    ...sorting,
    group: oneOf(['domain', 'metric']),
    archived: oneOf(['shown']),
    view: oneOf(['time']),
  }),
)

const editorSearch = lenient(
  z.object({
    draft: text,
    gap: text,
    metric: text,
    // What it applies to, by the names of its metrics and values, of any dimension: A|B.
    about: text,
    dates: text,
    setup: text,
    // Opened from a conflict: the item it disagrees with stays in view.
    beside: text,
    // The draft a new item kept itself as: a reload opens it again.
    saved: text,
    // Opened from a card that asks the person to write: writing help opens with what it knew.
    from: oneOf(['ask', 'inbox', 'definition']),
  }),
)

/**
 * A new context item starts from a draft, a gap or what it is about; setup leads back to the
 * Inbox. A link from before `about` took a value of any dimension named one as `?market=`: it
 * reads as the first name it is about.
 */
export function contextEditorSearch(raw: Record<string, unknown>) {
  const search = editorSearch(raw)
  const { market: old } = raw
  if (typeof old !== 'string' || !old) return search
  return { ...search, about: [old, search.about].filter(Boolean).join('|'), market: undefined }
}

/** The Definitions list as it is shown: its view (?show=families, where a split lands), filters, search words, sort and group. */
export const definitionsSearch = lenient(
  z.object({
    show: oneOf(['metrics', 'families', 'dimensions', 'terms']),
    domain: text,
    status: text,
    synonyms: oneOf(['rows']),
    q: text,
    ...sorting,
    group: oneOf(['type', 'group', 'none']),
    setup: text,
  }),
)

/** A new term may start from its word (`name`, from Ask's gap card) or as another name for a definition. */
export const definitionEditorSearch = lenient(z.object({ name: text, sameAs: text }))

export const settingsSearch = lenient(z.object({ step: digits, setup: text, person: text }))

export const observabilitySearch = lenient(
  z.object({
    range: digits,
    domain: text,
    agent: text,
    group: oneOf(['none', 'domain', 'metric']),
    sort: text,
    view: text,
    quality: text,
    answer: text,
    gap: text,
    month: text,
    metric: text,
    reported: text,
    q: text,
    // The order the filter chips were put in, when it is not the fields' own.
    chips: text,
    // The days chosen on the chart: "2026-10-12..2026-10-18", or one day.
    days: z.optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/))),
  }),
)

export const helpSearch = lenient(z.object({ q: text }))

export const docsSearch = lenient(z.object({ q: text }))
