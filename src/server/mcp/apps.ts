import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { CLIENT_CAPABILITIES_META_KEY, type McpServer } from '@modelcontextprotocol/server'

/*
  The draft card (Route 2 spike): one MCP App (the io.modelcontextprotocol/ui extension, "MCP
  Apps"), a read-only view of the person's own draft that a host which renders apps draws in the
  chat when its agent calls read_draft. read_draft names the view in its _meta; the host reads the
  view as a resource and hands it the call's result. The view holds no rights of its own: it can
  only ask the host to call read_draft again. Off unless FOOTNOTE_MCP_APPS=on, and never on the
  demo (src/server/config/env.ts). The view is src/web/mcp-apps, bundled by
  scripts/generate-mcp-apps.ts into ./draft-card.html.
*/

export const DRAFT_CARD_URI = 'ui://footnote/draft-card.html'
/** The MCP Apps view's type, and the extension a client lists when it renders them. */
export const MCP_APP_MIME = 'text/html;profile=mcp-app'
export const UI_EXTENSION = 'io.modelcontextprotocol/ui'

/** What read_draft's _meta says when the card is on: its view, for the model and for the view. */
export const draftCardToolMeta = {
  ui: { resourceUri: DRAFT_CARD_URI, visibility: ['model', 'app'] },
  // The key hosts read before the ui object (ext-apps, RESOURCE_URI_META_KEY).
  'ui/resourceUri': DRAFT_CARD_URI,
}

/**
 * Whether the client that sent this request may draw the card: false only when it says what it
 * supports and that leaves MCP Apps out. Protocol 2026-07-28 sends the client's capabilities with
 * every request; earlier ones only when a session starts, which this stateless server does not
 * keep, so a tools/list there says nothing, and a host that draws no apps ignores the _meta.
 */
export function mayRenderApps(body: unknown): boolean {
  const params = (body as { params?: Record<string, unknown> } | undefined)?.params
  const capabilities = ((params?._meta as Record<string, unknown> | undefined)?.[
    CLIENT_CAPABILITIES_META_KEY
  ] ?? params?.capabilities) as { extensions?: Record<string, unknown> } | undefined
  if (!capabilities) return true
  const ui = capabilities.extensions?.[UI_EXTENSION] as { mimeTypes?: unknown } | undefined
  return Array.isArray(ui?.mimeTypes) && ui.mimeTypes.includes(MCP_APP_MIME)
}

const require = createRequire(import.meta.url)
let html: Promise<string> | undefined
/** The card's one file, with the product's font (Nunito Sans, latin) written in as data. */
export function draftCardHtml(): Promise<string> {
  html ??= Promise.all([
    readFile(new URL('./draft-card.html', import.meta.url), 'utf8'),
    readFile(
      require.resolve('@fontsource-variable/nunito-sans/files/nunito-sans-latin-wght-normal.woff2'),
    ),
  ]).then(([page, font]) =>
    page.replace(
      '<!-- font -->',
      `<style>@font-face{font-family:'Nunito Sans Variable';font-style:normal;font-display:swap;font-weight:200 1000;src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2-variations')}</style>`,
    ),
  )
  html.catch(() => {
    html = undefined
  })
  return html
}

/** Serves the card as the resource read_draft names. */
export function registerDraftCard(server: McpServer) {
  // The view loads nothing and reaches nothing: an empty policy, which hosts enforce as well.
  const ui = { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true }
  server.registerResource(
    'draft-card',
    DRAFT_CARD_URI,
    {
      title: 'Draft card',
      description: 'A read-only view of one of your drafts, drawn when read_draft is called.',
      mimeType: MCP_APP_MIME,
      _meta: { ui },
    },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: MCP_APP_MIME, text: await draftCardHtml(), _meta: { ui } },
      ],
    }),
  )
}
