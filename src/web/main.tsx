import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createRouter, RouterProvider, type AnyRoute } from '@tanstack/react-router'
import './styles/index.css'
import { bindRouter } from '@/lib/router'
import { appPath, BASE, withoutTrailingSlash } from '@/lib/base'
import { keepLinksUnder } from '@/lib/base-links'
import { browserDemo, mockControls, showDemoBar, startApi } from '@/api'
import { routeTree } from './routeTree.gen'

// The browser demo says what it is over every screen, from the first paint (api/mock/demo-bar.ts).
if (browserDemo) showDemoBar()
// An app built under a base keeps the links it draws under it (lib/base-links.ts).
if (BASE) keepLinksUnder(BASE)

// The binding first. The mock reads the review flags of the address it starts at (?demo=setup is
// a new install from the first paint).
startApi()
mockControls?.setAddress({
  path: appPath(window.location.pathname) ?? window.location.pathname,
  query: Object.fromEntries(new URLSearchParams(window.location.search)),
})

// The host may add a slash to the address (Vercel's trailingSlash); the app's paths have none.
const untrailed = withoutTrailingSlash(window.location)
if (untrailed) window.history.replaceState(window.history.state, '', untrailed)

const router = createRouter({
  routeTree,
  // The router reads and writes addresses under the base the app was built for (lib/base.ts).
  basepath: import.meta.env.BASE_URL,
  // Search params are plain text, read and written as they are (?step=3 is the text "3").
  parseSearch: (search) => Object.fromEntries(new URLSearchParams(search)),
  stringifySearch: (search) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(search)) if (v !== undefined) q.set(k, String(v))
    const s = q.toString()
    return s ? `?${s}` : ''
  },
  // A page's own loading state starts at once and waits its 150ms (lib/loading.ts).
  defaultPendingMs: 0,
  defaultPendingMinMs: 0,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

bindRouter(router)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)

// After the first paint the app is ready: from then on a dock or a row that arrives moves in; what is
// on screen at load is simply there (docs/design/motion.md: no page-enter transition).
const ready = router.subscribe('onResolved', () => {
  ready()
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.documentElement.setAttribute('data-ready', '')),
  )
  // The pages that are not on the first load (routes/**/*.lazy.tsx: the review, the editors,
  // Observability, Settings, Help and the documentation) are fetched once the browser is idle
  // after the first page, so opening one rarely waits; hovering a link fetches it sooner.
  const idle = (fn: () => void) =>
    typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(fn, { timeout: 3000 })
      : setTimeout(fn, 1500)
  idle(() => {
    for (const route of Object.values(router.routesById) as AnyRoute[])
      if (route.lazyFn) void router.loadRouteChunk(route)
    // The context item's quick view, so a click on one never waits for its code.
    void import('@/components/footnote/fact-peek')
    // A definition's quick view, for the same reason.
    void import('@/components/footnote/definition-panel')
    // Where it says that, which an answer's quoted line opens.
    void import('@/components/footnote/where-panel')
    // A name card's words, so the first card never opens empty.
    void import('@/components/footnote/name-card-body')
  })
})
