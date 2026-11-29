import { cardOf, type Card, type ReadDraftResult } from './draft-card-model.ts'

/*
  The draft card (Route 2 spike): an MCP App view (the io.modelcontextprotocol/ui extension) that
  shows one of the person's own drafts inside their AI app's chat, read only. The host draws it
  when its agent calls read_draft and hands it that call's result. It talks only to the host, by
  postMessage to its parent; the host's own calls are the only way it reaches the server, and it
  asks for one thing: read_draft again, when the person presses Refresh. It writes nothing,
  sends nothing and holds no token. scripts/generate-mcp-apps.ts bundles it into one file with
  the product's tokens and a content security policy (src/server/mcp/draft-card.html).
*/

/** The MCP Apps protocol this view speaks (ext-apps, LATEST_PROTOCOL_VERSION). */
const PROTOCOL = '2026-01-26'

type Message = {
  jsonrpc: '2.0'
  id?: number | string
  method?: string
  params?: Record<string, unknown>
  result?: Record<string, unknown>
  error?: { message?: string }
}

const pending = new Map<number, (message: Message) => void>()
let nextId = 1
let canCallTools = false
let canOpenLinks = false
let current: Card | null = null
let reading = false

const post = (message: Message) => window.parent.postMessage(message, '*')
const notify = (method: string, params: Record<string, unknown> = {}) =>
  post({ jsonrpc: '2.0', method, params })
function request(method: string, params: Record<string, unknown>): Promise<Message> {
  const id = nextId++
  post({ jsonrpc: '2.0', id, method, params })
  return new Promise((resolve) => pending.set(id, resolve))
}

function theme(context: Record<string, unknown> | undefined) {
  const said = context?.theme
  if (said === 'dark' || said === 'light')
    document.documentElement.classList.toggle('dark', said === 'dark')
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  words?: string,
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag)
  made.className = className
  // The person's words are text, never markup.
  if (words !== undefined) made.textContent = words
  return made
}

function draw(card: Card) {
  current = card
  const root = document.getElementById('card')!
  root.replaceChildren()
  if (card.kind === 'refused') {
    root.append(element('p', 'card-refused', card.message))
    return
  }
  const head = element('header', 'card-head')
  const heading = element('div', 'card-heading')
  heading.append(element('p', 'card-state', card.state), element('h1', 'card-title', card.title))
  if (card.meta) heading.append(element('p', 'card-meta', card.meta))
  if (card.unchecked)
    heading.append(
      element(
        'p',
        'card-unchecked',
        'Some fields were written for you, and you have not checked them yet.',
      ),
    )
  head.append(heading)
  root.append(head)
  if (card.blocking.length) {
    const blocking = element('section', 'card-blocking')
    blocking.setAttribute('aria-label', 'Before it can be sent')
    blocking.append(element('p', 'card-blocking-head', 'Before it can be sent'))
    const list = element('ul', 'card-lines')
    for (const reason of card.blocking) list.append(element('li', '', reason))
    blocking.append(list)
    root.append(blocking)
  }
  const rows = element('dl', 'card-rows')
  for (const row of card.rows) {
    const term = element('dt', 'card-label', row.label)
    const value = element('dd', 'card-value')
    const lines = element(row.lines.length > 1 ? 'ul' : 'div', 'card-lines')
    for (const line of row.lines)
      lines.append(element(row.lines.length > 1 ? 'li' : 'p', 'card-line', line))
    value.append(lines)
    if (row.changed)
      value.append(
        element('p', row.unchecked ? 'card-changed card-unchecked' : 'card-changed', row.changed),
      )
    rows.append(term, value)
  }
  if (!card.rows.length) root.append(element('p', 'card-empty', 'Nothing is written yet.'))
  else root.append(rows)
  const actions = element('footer', 'card-actions')
  if (card.url && canOpenLinks) {
    const open = element('button', 'card-button card-button-primary', 'Open the draft')
    open.type = 'button'
    open.addEventListener('click', () => void request('ui/open-link', { url: card.url }))
    actions.append(open)
  }
  if (canCallTools) {
    const refresh = element('button', 'card-button', reading ? 'Reading' : 'Refresh')
    refresh.type = 'button'
    refresh.disabled = reading
    refresh.addEventListener('click', () => void refreshDraft(card.draftId))
    actions.append(refresh)
  }
  actions.append(element('p', 'card-note', 'Read only. Edit it in the app, or ask your agent.'))
  root.append(actions)
}

const resultOf = (params: Record<string, unknown> | undefined) =>
  cardOf(params?.structuredContent as ReadDraftResult | undefined)

async function refreshDraft(draftId: string) {
  if (reading) return
  reading = true
  if (current) draw(current)
  const reply = await request('tools/call', {
    name: 'read_draft',
    arguments: { draft_id: draftId },
  })
  reading = false
  draw(
    reply.error
      ? { kind: 'refused', message: 'The draft could not be read again.' }
      : resultOf(reply.result),
  )
}

window.addEventListener('message', (event: MessageEvent<Message>) => {
  // Only the host that framed the card speaks to it.
  if (event.source !== window.parent) return
  const message = event.data
  if (message?.jsonrpc !== '2.0') return
  if (message.id !== undefined && !message.method) {
    const resolve = pending.get(Number(message.id))
    pending.delete(Number(message.id))
    resolve?.(message)
    return
  }
  if (message.method === 'ui/notifications/tool-result') draw(resultOf(message.params))
  if (message.method === 'ui/notifications/host-context-changed') theme(message.params)
  if (message.method === 'ui/resource-teardown' && message.id !== undefined)
    post({ jsonrpc: '2.0', id: message.id, result: {} })
})

// Tell the host the height the card needs, so the chat makes room for it.
new ResizeObserver(() =>
  notify('ui/notifications/size-changed', {
    height: Math.ceil(document.documentElement.getBoundingClientRect().height),
  }),
).observe(document.documentElement)

// The system's theme until the host says its own.
theme({ theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' })
void request('ui/initialize', {
  appInfo: { name: 'draft-card', version: '1.0.0' },
  appCapabilities: {},
  protocolVersion: PROTOCOL,
}).then((reply) => {
  const host = reply.result as
    | { hostCapabilities?: Record<string, unknown>; hostContext?: Record<string, unknown> }
    | undefined
  canCallTools = Boolean(host?.hostCapabilities?.serverTools)
  canOpenLinks = Boolean(host?.hostCapabilities?.openLinks)
  theme(host?.hostContext)
  notify('ui/notifications/initialized')
  if (current) draw(current)
})
