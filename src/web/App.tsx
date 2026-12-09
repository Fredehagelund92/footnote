import * as React from 'react'
import { Outlet } from '@tanstack/react-router'
import { QueryClientProvider, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { mockControls } from '@/api'
import { createQueryClient } from '@/api/query-client'
import {
  afterSomeoneElse,
  InDock,
  isPageQuery,
  laterQueries,
  sessionQuery,
  sharedQueries,
  useSession,
} from '@/api/queries'
import { AppSidebar } from '@/components/app-sidebar'
import { CommandPalette } from '@/components/command-palette'
import { ShortcutsDialog } from '@/components/shortcuts-dialog'
import { ReportDialog } from '@/components/report-dialog'
import { UndoKey } from '@/lib/undo'
import { ErrorBoundary, useReadsReset } from '@/components/error-boundary'
import { AppError } from '@/pages/app-error'
import { PRODUCT } from '@/lib/brand'
import { closeDock, DOCK_TITLE, returnFromDock, useDock, useDockBackKey } from '@/lib/dock'
import { DockFrame, DockWaiting } from '@/components/dock'
import { familyParts } from '@/components/footnote/family-parts'
import { reportParts } from '@/components/footnote/report-parts'
import { DockLeaving, pictureOf, setLeavingDock, useLeavingDock } from '@/components/dock-leaving'
import type * as LiftMotion from '@/lib/lift-motion'
import '@/lib/cause'
import { useAfter } from '@/lib/loading'
import { ViewAsSwitching, useSwitchingTo } from '@/components/view-as'
import { DefinitionPeek } from '@/components/footnote/definition-peek'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Toaster, useSonner } from '@/components/ui/sonner'
import { allFloors, floorUnder, useFloorsVersion } from '@/lib/toast-floor'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NameCard } from '@/components/footnote/name-card'
import { NameCardSlot } from '@/components/footnote/tag-chip'
import { useDockOverPage, useIsMobile, useIsNarrow } from '@/hooks/use-mobile'
import { onOpen, open } from '@/lib/events'
import { foldStep, startFold } from '@/lib/sidebar-fold'
import { clamp, readWidth, saveWidth } from '@/lib/pane-width'
import { navigate, redirectTo, useInAppLinks, useRoute } from '@/lib/router'
import { rememberSignedOut } from '@/lib/demo-profiles'
import { ThemeProvider } from '@/lib/theme'
import { AskDock } from '@/pages/ask'
import { ReviewSheet } from '@/pages/review'
import { SignInPage } from '@/pages/signin'
import type { Shape } from '@/components/footnote/app-skeleton'

// The skeletons' shapes come with their own code (components/footnote/app-skeleton.tsx), fetched as
// the app starts: they show only after 150ms, by which time it is in.
const skeletons = import('@/components/footnote/app-skeleton')
const PageShape = React.lazy(() => skeletons.then((m) => ({ default: m.PageShape })))
const ShellShape = React.lazy(() => skeletons.then((m) => ({ default: m.ShellShape })))

/**
 * A lazy page's fallback, in the page's own shape: nothing for 150ms, so a chunk already fetched never
 * flashes a skeleton. The review: its list, the document and the side panel. An editor: the
 * toolbar row and the sheet on its canvas. Definitions: the header, the list's bars at their own
 * heights and its rows. Any other page (Observability, Settings, Help): its header and a
 * frame of rows. The documentation, outside the app's shell: its header, then its home or a page.
 */
export function Loading({ shape }: { shape: Shape }) {
  const shown = useAfter(true)
  if (!shown) return null
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading"
      className={
        shape === 'docs-home' || shape === 'docs-page'
          ? 'min-h-svh bg-background'
          : 'flex h-full min-h-0 flex-col'
      }
    >
      <React.Suspense fallback={null}>
        <PageShape shape={shape} />
      </React.Suspense>
    </div>
  )
}

/** How long the app waits for its first reads before it says it is still connecting. */
const STILL_CONNECTING = 6000

/**
 * The whole app while its shared reads load, in its shape (ShellShape); nothing for 150ms. A wait
 * that outlasts six seconds says so, so a service that is slow to answer never looks stuck.
 */
function ShellSkeleton() {
  const shown = useAfter(true)
  const long = useAfter(true, STILL_CONNECTING)
  return (
    <>
      {shown && (
        <React.Suspense fallback={null}>
          <ShellShape />
        </React.Suspense>
      )}
      {long && (
        <p
          role="status"
          className="pointer-events-none fixed inset-x-4 bottom-6 text-center text-sm text-muted-foreground"
        >
          Still connecting to {PRODUCT}…
        </p>
      )}
    </>
  )
}

// A topic's answer panel opens only from Observability, so it comes with that page's code
// (pages/observability) rather than the first load; its frame shows while that code loads.
const AnswerPanel = React.lazy(() =>
  import('@/pages/observability').then((m) => ({ default: m.AnswerPanel })),
)

// The conflict dock opens from a list, an answer or a card; its view comes with its own code.
const ConflictDock = React.lazy(() =>
  import('@/pages/conflicts').then((m) => ({ default: m.ConflictDock })),
)

// A group's Always line and what agents asked open from Context by time, with its code.
const AlwaysDock = React.lazy(() =>
  import('@/pages/context-time').then((m) => ({ default: m.AlwaysDock })),
)
const AskedDock = React.lazy(() =>
  import('@/pages/context-time').then((m) => ({ default: m.AskedDock })),
)

// Writing help opens only from the editor, so its dock comes with that page's code (pages/editor)
// rather than the first load; its frame shows while that code loads.
const WritingHelpDock = React.lazy(() =>
  import('@/pages/editor').then((m) => ({ default: m.WritingHelpDock })),
)

// Something wrong? opens from Bad answer or More under an answer; its form comes with its own code.
const ReportPanel = React.lazy(() =>
  import('@/components/footnote/report-panel').then((m) => ({ default: m.ReportPanel })),
)

// A context item's quick view opens from a click, so its code is not on the first load: it is
// fetched once the browser is idle after the first page (main.tsx), before anything is clicked.
const FactPeek = React.lazy(() =>
  import('@/components/footnote/fact-peek').then((m) => ({ default: m.FactPeek })),
)

// A suggested family's panel opens only from the Names card, so its code comes when it opens.
const SuggestedFamilyPeek = React.lazy(() => import('@/components/footnote/suggested-family-peek'))
const DraftTryDock = React.lazy(() => import('@/components/footnote/draft-try'))

// Where it says that opens from an answer's quoted line, and Share chat from Ask's More: each
// comes with its own code when it opens.
const WherePanel = React.lazy(() =>
  import('@/components/footnote/where-panel').then((m) => ({ default: m.WherePanel })),
)
const ShareChatPanel = React.lazy(() =>
  import('@/components/footnote/share-chat').then((m) => ({ default: m.ShareChatPanel })),
)

// Connect an agent is asked for now and then, so its dialog is not on the first load: its code is
// fetched with Settings, which shows the same body, once the browser is idle (main.tsx), and the
// dialog mounts the first time it is asked for.
const ConnectAgentDialog = React.lazy(() =>
  import('@/components/connect-agent').then((m) => ({ default: m.ConnectAgentDialog })),
)

function ConnectAgentOnOpen() {
  const [asked, setAsked] = React.useState(false)
  React.useEffect(() => onOpen('connect', () => setAsked(true)), [])
  return asked ? (
    <React.Suspense fallback={null}>
      <ConnectAgentDialog />
    </React.Suspense>
  ) : null
}

/** A screen behind its own error boundary, reset on every navigation, so one failure never blanks the app. */
function SafeScreen() {
  const { path } = useRoute()
  const reset = useReadsReset()
  return (
    <ErrorBoundary
      key={path}
      onReset={reset}
      frame={(body) => (
        <div className="flex h-full min-h-0 flex-col">
          {/* A page that failed has no header of its own: a phone keeps its way to the menu. */}
          <div className="flex h-bar shrink-0 items-center border-b px-2 md:hidden">
            <SidebarTrigger aria-label="Open the menu" />
          </div>
          <div className="min-h-0 flex-1">{body}</div>
        </div>
      )}
    >
      <Outlet />
    </ErrorBoundary>
  )
}

function SafeDock() {
  const dock = useDock()
  const reset = useReadsReset()
  const title = dock ? DOCK_TITLE[dock.kind] : ''
  return (
    <ErrorBoundary
      key={`${dock?.kind}.${dock?.id}`}
      what="panel"
      frame={(body) => <DockFrame title={title}>{body}</DockFrame>}
      onReset={reset}
    >
      <InDock.Provider value>
        <div
          data-slot="dock"
          className="h-full dock-swap"
          onKeyDown={(e) => {
            // A list row's peek, and By time's Always line and asked mark, close on Escape from
            // inside; a field, menu or dialog in it keeps its own Escape.
            if (e.key !== 'Escape' || e.defaultPrevented) return
            if (!['context', 'def', 'family', 'always', 'asked'].includes(dock?.kind ?? '')) return
            if (
              (e.target as HTMLElement).closest(
                'input, textarea, [contenteditable], [role=menu], [role=listbox], [role=dialog]',
              )
            )
              return
            e.preventDefault()
            closeDock()
          }}
        >
          <DockContent />
        </div>
      </InDock.Provider>
    </ErrorBoundary>
  )
}

function DockContent() {
  const dock = useDock()
  if (!dock) return null
  switch (dock.kind) {
    case 'review':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.review} />}>
          <ReviewSheet cardId={dock.id!} />
        </React.Suspense>
      )
    case 'context':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.context} />}>
          <FactPeek id={dock.id!} />
        </React.Suspense>
      )
    case 'def':
      return <DefinitionPeek name={dock.id!} />
    case 'family':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.family} />}>
          <SuggestedFamilyPeek parts={familyParts} nameKey={dock.id!} />
        </React.Suspense>
      )
    case 'ask':
      return <AskDock />
    case 'try':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.try} />}>
          <DraftTryDock />
        </React.Suspense>
      )
    case 'write':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.write} />}>
          <WritingHelpDock />
        </React.Suspense>
      )
    case 'topic':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.topic} />}>
          <AnswerPanel id={dock.id!} />
        </React.Suspense>
      )
    case 'share':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.share} />}>
          <ShareChatPanel chat={dock.id ?? ''} />
        </React.Suspense>
      )
    case 'report':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.report} />}>
          <ReportPanel id={dock.id!} parts={reportParts} />
        </React.Suspense>
      )
    case 'where':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.where} />}>
          <WherePanel id={dock.id!} />
        </React.Suspense>
      )
    case 'conflict':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.conflict} />}>
          <ConflictDock pairKey={dock.id ?? ''} />
        </React.Suspense>
      )
    case 'always':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.always} />}>
          <AlwaysDock id={dock.id ?? ''} />
        </React.Suspense>
      )
    case 'asked':
      return (
        <React.Suspense fallback={<DockWaiting title={DOCK_TITLE.asked} />}>
          <AskedDock id={dock.id ?? ''} />
        </React.Suspense>
      )
  }
}

/** The app inside its shell: the sidebar, the page and the dock. Signed out, the sign-in page. */
export function AppShell() {
  const { user } = useSession()
  if (!user) return <SignInPage />
  return <Shell />
}

function Shell() {
  const dock = useDock()
  const isMobile = useIsMobile()
  // Under 1100 px there is no room for the dock beside the page: on a tablet it is a sheet over the
  // page, which keeps its width and waits behind a scrim; on a phone it fills the screen.
  const overPage = useDockOverPage()
  const sheet = !!dock && overPage && !isMobile
  const sheetNode = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    // The page behind the sheet is inert, so focus that was on it goes into the sheet.
    const node = sheetNode.current
    if (sheet && node && !node.contains(document.activeElement)) node.focus({ preventScroll: true })
  }, [sheet])
  const { parts } = useRoute()
  // The demo is switching person: the page waits, inert, under ViewAsSwitching's line.
  const switching = !!useSwitchingTo()
  useDockBackKey()
  // Closed, the dock gives focus back to the list row it opened from.
  const dockOpen = !!dock
  React.useEffect(() => {
    if (!dockOpen) returnFromDock()
  }, [dockOpen])
  // A dock that closes leaves as a picture of itself over the page, which has already widened.
  const dockNode = React.useRef<HTMLDivElement | null>(null)
  const dockWidth = React.useRef(0)
  const dockScrolls = React.useRef(new Map<HTMLElement, [number, number]>())
  const leaving = useLeavingDock()
  React.useLayoutEffect(() => {
    const node = dockNode.current
    if (!dockOpen || !node || isMobile) return
    const watch = new ResizeObserver(([entry]) => {
      dockWidth.current = entry?.borderBoxSize?.[0]?.inlineSize ?? node.offsetWidth
    })
    dockWidth.current = node.offsetWidth
    watch.observe(node)
    // Scroll offsets are read while the panel is attached; once it is removed they read 0.
    const offsets = dockScrolls.current
    offsets.clear()
    const onScroll = (e: Event) => {
      if (e.target instanceof HTMLElement)
        offsets.set(e.target, [e.target.scrollTop, e.target.scrollLeft])
    }
    node.addEventListener('scroll', onScroll, true)
    return () => {
      watch.disconnect()
      node.removeEventListener('scroll', onScroll, true)
    }
  }, [dockOpen, dock?.width, isMobile, overPage])
  React.useLayoutEffect(() => {
    if (dockOpen) {
      setLeavingDock(null)
      return
    }
    // React clears the ref when the panel unmounts; the node itself keeps what it showed.
    const node = dockNode.current
    dockNode.current = null
    if (!node || isMobile || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setLeavingDock(pictureOf(node, dockWidth.current, dockScrolls.current))
  }, [dockOpen, isMobile])
  // The page glides with the panel: laid out at once, as it always was, then moved from where its
  // first heading was to where it is, by translate. A press with the pointer does it; a key, Back
  // and Forward, and reduced motion change the page at once.
  const pageBox = React.useRef<HTMLDivElement>(null)
  // The glide's code comes once the app has drawn, long before anyone opens a panel.
  const [motion, setMotion] = React.useState<typeof LiftMotion>()
  React.useEffect(() => {
    void import('@/lib/lift-motion').then(setMotion)
  }, [])
  const beside = dockOpen && !overPage
  React.useLayoutEffect(() => {
    if (pageBox.current) motion?.watchPage(pageBox.current, beside, isMobile)
  })
  // The sidebar folds to its rail while the dock is open beside the page or a review is on screen,
  // and in a window under 1024 px wide, and comes back when they close or the window widens. A page
  // that loads that way starts folded, so nothing jumps after the first paint.
  const narrow = useIsNarrow()
  const reasons = {
    dock: (!!dock && !overPage) || (parts[0] === 'inbox' && parts[2] === 'review'),
    narrow,
  }
  const [fold, setFold] = React.useState(() => startFold(reasons))
  // The left navigation's width, dragged on its rail, kept for the session.
  const [sidebarWidth, setSidebarWidth] = React.useState(() =>
    clamp(readWidth('sidebar', 256), 200, 360),
  )
  // The fold follows the dock in the same render as the dock itself, so the page reflows once, in one
  // frame, and that fold is instant (data-fold="auto"); the page then glides to its place (above).
  // Only a person's own fold animates the sidebar.
  const [had, setHad] = React.useState(reasons)
  const [auto, setAuto] = React.useState(false)
  if (had.dock !== reasons.dock || had.narrow !== reasons.narrow) {
    setHad(reasons)
    setAuto(true)
    setFold(foldStep(fold, had, reasons))
  }

  React.useEffect(() => {
    if (!auto) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setAuto(false))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [auto])

  return (
    <SidebarProvider
      open={fold.open}
      onOpenChange={(o) => {
        setAuto(false)
        setFold((f) => ({ ...f, open: o }))
      }}
      data-fold={auto ? 'auto' : undefined}
      className="h-svh overflow-clip"
      style={{ '--sidebar-width': `${sidebarWidth}px` } as React.CSSProperties}
    >
      {/* The first stop for the keyboard: past the sidebar, straight to the page. A button, since a #link would change the address. */}
      <button
        type="button"
        className="pointer-events-none fixed top-3 left-3 z-skip rounded-md bg-background px-3 py-2 text-sm font-medium opacity-0 shadow-md focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => {
          // A page can name where it starts (Ask: the box to ask in); otherwise the page itself.
          const main = document.querySelector<HTMLElement>('[data-slot=sidebar-inset]')
          const target = document.querySelector<HTMLElement>('[data-skip-target]') ?? main
          main?.setAttribute('tabindex', '-1')
          target?.focus()
        }}
      >
        Skip to the content
      </button>
      {/* The instant fold is marked on the sidebar itself too: it must change in the same moment as its
          state, and an ancestor's attribute is set only after the sidebar's own. */}
      <AppSidebar
        instant={auto}
        onWidth={(w, done) => {
          const next = clamp(w, 200, 360)
          setSidebarWidth(next)
          if (done) saveWidth('sidebar', next)
        }}
      />
      <SidebarInset className="min-h-0 min-w-0 overflow-clip">
        {/* One tree at every width: the page keeps its place, so opening a peek keeps its search,
            filters, ticked rows and scroll, and crossing to a phone's width keeps what it holds,
            such as a connection just tested. Under 1100 px the dock is over the page, below. */}
        <ResizablePanelGroup orientation="horizontal" id="shell">
          <ResizablePanel
            id="page"
            elementRef={pageBox}
            minSize={overPage ? undefined : 360}
            inert={sheet || switching || undefined}
            aria-busy={switching || undefined}
          >
            <SafeScreen />
          </ResizablePanel>
          {dock && !overPage && <ResizableHandle withHandle />}
          {dock && !overPage && (
            <ResizablePanel
              id={`dock-${dock.width}`}
              key={dock.width}
              defaultSize={clamp(readWidth(`dock-${dock.width}`, dock.width), 400, 960)}
              minSize={400}
              maxSize={960}
              groupResizeBehavior="preserve-pixel-size"
              onResize={(size) => saveWidth(`dock-${dock.width}`, size.inPixels)}
            >
              {/* The dock arrives: a 16px slide and a fade in 220ms; its content changing (peek to peek) only fades. */}
              <div
                className="h-full dock-enter"
                ref={(node) => {
                  if (node) dockNode.current = node
                }}
              >
                <SafeDock />
              </div>
            </ResizablePanel>
          )}
        </ResizablePanelGroup>
        {sheet && (
          <>
            {/* The page waits behind the scrim dialogs and sheets have; a press on it closes the sheet. */}
            <div
              aria-hidden="true"
              className="absolute inset-0 z-dock bg-scrim dock-swap supports-backdrop-filter:backdrop-blur-xs"
              onClick={closeDock}
            />
            {/* As wide as beside the page, never wider than it; it arrives as the dock does. */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label={DOCK_TITLE[dock.kind]}
              tabIndex={-1}
              onKeyDown={(e) => {
                // Any panel in the sheet closes on Escape; a field, menu or dialog in it keeps its own.
                if (e.key !== 'Escape' || e.defaultPrevented) return
                const keeps = (e.target as HTMLElement).closest(
                  'input, textarea, [contenteditable], [role=menu], [role=listbox], [role=dialog]',
                )
                if (keeps && keeps !== e.currentTarget) return
                e.preventDefault()
                closeDock()
              }}
              className="absolute inset-y-0 right-0 z-dock dock-enter border-l bg-background shadow-lift outline-none"
              style={{ width: `min(${dock.width}px, 100%)` }}
              ref={(node) => {
                sheetNode.current = node
                if (node) dockNode.current = node
              }}
            >
              <SafeDock />
            </div>
          </>
        )}
        {leaving && <DockLeaving picture={leaving} />}
        <ViewAsSwitching />
        {isMobile && dock && (
          <div className="fixed inset-0 z-dock dock-enter bg-background">
            <SafeDock />
          </div>
        )}
      </SidebarInset>
    </SidebarProvider>
  )
}

/**
 * The mock binding plays the review flags in the address (?demo=, ?state=, ?slow=1 and the rest):
 * every move tells it where the app is. A flag that sets a fault starts the page's own load again;
 * one that changes the demo's world refreshes everything. The http binding has no flags.
 */
function ScenarioSync() {
  const { path, query } = useRoute()
  const queryClient = useQueryClient()
  const search = query.toString()
  React.useLayoutEffect(() => {
    if (!mockControls) return
    const changed = mockControls.setAddress({
      path,
      query: Object.fromEntries(new URLSearchParams(search)),
    })
    if (changed.fault) void queryClient.resetQueries({ predicate: (q) => isPageQuery(q.queryKey) })
    if (changed.data) void queryClient.invalidateQueries()
  }, [path, search, queryClient])
  return null
}

function Gate() {
  const { user } = useSession()
  const route = useRoute()
  useInAppLinks()
  React.useEffect(() => {
    // The documentation is a public site: it needs nobody signed in. An agent's consent page and a
    // question link's page ask a person who is not signed in to sign in there, and stay.
    if (!user && !['signin', 'docs', 'connect', 'question'].includes(route.parts[0] ?? ''))
      navigate('/signin')
    // Signed in, there is nobody to pick: a sign-in that just finished, or /signin opened again,
    // lands where the app opens (routes/index.tsx).
    if (user && route.parts[0] === 'signin') redirectTo('/')
    // Signed in again, so a later sign-out of the demo is a new one (lib/demo-profiles).
    if (user) rememberSignedOut(false)
  }, [user, route.parts])
  // ?open=palette, connect, shortcuts or report opens that overlay, so every state has a link.
  const overlay = route.query.get('open')
  React.useEffect(() => {
    if (
      overlay === 'palette' ||
      overlay === 'connect' ||
      overlay === 'shortcuts' ||
      overlay === 'report'
    )
      setTimeout(() => open(overlay), 0)
  }, [overlay])
  // The documentation, sign-in or the app in its shell (routes/).
  return <Outlet />
}

/**
 * The shared reads every screen uses (the session, the workspace, the library), loaded once before
 * the app is drawn, so a screen reads them from the cache and never waits. Until then the app shows
 * its own skeleton (ShellSkeleton), never a blank window. Signed out, only the session: the sign-in
 * page and the documentation need nothing else. A read that failed does not hold the app back: a
 * screen that needs it shows the failure in its own frame. The reviews start at the same time
 * and hold back only the Inbox, whose page they are (laterQueries).
 */
function Loaded({ children }: { children: React.ReactNode }) {
  const session = useQuery(sessionQuery())
  const signedIn = !!session.data?.user
  const rest = useQueries({
    queries: sharedQueries().map((q) => ({ ...q, enabled: signedIn })),
  })
  const later = useQueries({
    queries: laterQueries().map((q) => ({ ...q, enabled: signedIn })),
  })
  const { parts } = useRoute()
  // The sign-in page, an agent's consent page and a question link's page wait for the session
  // alone; anything else waits in the shape it will have.
  const alone = ['signin', 'connect', 'question'].includes(parts[0] ?? '')
  const waiting = alone ? null : <ShellSkeleton />
  // Opened at the Inbox, the shell waits for the reviews too, the page's own read: the page draws
  // with it, never later under a search or a click already started. Once drawn, the shell stays,
  // and a move to the Inbox waits in the page's own frame.
  const [drawn, setDrawn] = React.useState(false)
  const held = parts[0] === 'inbox' && !drawn ? [...rest, ...later] : rest
  // A read that failed once never holds the app again: read again it is pending for a moment, and
  // the app drawn over it must stay, with the screen that shows its failure, never go back to the
  // skeleton and come up again for ever.
  const [failedReads, setFailedReads] = React.useState<readonly number[]>([])
  // Signed out the reads are off but keep their last failure: it is forgotten, not counted again.
  const failedNow = signedIn
    ? held.flatMap((q, i) => (q.isError && !failedReads.includes(i) ? [i] : []))
    : []
  if (failedNow.length) setFailedReads([...failedReads, ...failedNow])
  if (!signedIn && failedReads.length) setFailedReads([])
  // The session check failed, not signed out: the app cannot open, and says so with Try again.
  if (!session.data && session.isError)
    return (
      <AppError
        error={session.error}
        onRetry={() => {
          mockControls?.retried()
          void session.refetch()
        }}
        trying={session.isFetching}
      />
    )
  if (!session.data) return waiting
  if (signedIn && held.some((q, i) => q.data === undefined && !failedReads.includes(i)))
    return waiting
  if (signedIn && !drawn) setDrawn(true)
  return children
}

/** How far a toast sits from the window's right and bottom edges, and above a floor, in px. */
const TOAST_EDGE = 16
const TOAST_ABOVE = 8

/**
 * Toasts sit in the bottom right corner, and never cover what is at the foot of the window under
 * them: a card's decisions, a list's count or selection bar, the Ask box (`useToastFloor`). Then
 * they sit just above it. In the review a narrower toast stays inside the decision's column.
 */
function AppToaster() {
  const { parts } = useRoute()
  const review = parts[0] === 'inbox' && parts[2] === 'review'
  const width = review ? 300 : 356
  const shown = useSonner().toasts.length > 0
  const floors = useFloorsVersion()
  const [lift, setLift] = React.useState(0)
  React.useLayoutEffect(() => {
    if (!shown) return
    // Sonner gives a phone (under 600px) the whole width.
    const measure = () => {
      const w = window.innerWidth
      const left = w < 600 ? 0 : w - TOAST_EDGE - width
      setLift(floorUnder({ left, right: w }))
    }
    measure()
    const sizes = new ResizeObserver(measure)
    for (const el of allFloors()) {
      sizes.observe(el)
      el.addEventListener('transitionend', measure)
    }
    window.addEventListener('resize', measure)
    return () => {
      sizes.disconnect()
      for (const el of allFloors()) el.removeEventListener('transitionend', measure)
      window.removeEventListener('resize', measure)
    }
  }, [shown, floors, width])
  const bottom = lift ? lift + TOAST_ABOVE : TOAST_EDGE
  return (
    <Toaster
      position="bottom-right"
      offset={{ bottom, right: TOAST_EDGE }}
      mobileOffset={{ bottom, left: TOAST_EDGE, right: TOAST_EDGE }}
      style={{ '--width': `${width}px` } as React.CSSProperties}
    />
  )
}

const queryClient = createQueryClient({
  // A session that ended: everything cached was the person's, and the sign-in page comes next.
  onSignedOut: () => void queryClient.invalidateQueries({ queryKey: sessionQuery().queryKey }),
  // Another tab signed this browser in as someone else: the app moves to them.
  onSomeoneElse: () => void afterSomeoneElse(queryClient),
})

/** The theme, which a new ?theme= in the address switches to, as it does on load. */
function AddressTheme({ children }: { children: React.ReactNode }) {
  return <ThemeProvider asked={useRoute().query.get('theme')}>{children}</ThemeProvider>
}

/** The name card, for the chips that are drawn without importing it (tag-chip.tsx). */
const nameCardSlot = { NameCard }

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AddressTheme>
        <TooltipProvider>
          <NameCardSlot.Provider value={nameCardSlot}>
            <ScenarioSync />
            <Loaded>
              <Gate />
              <SignedIn>
                <CommandPalette />
                <ConnectAgentOnOpen />
                <ShortcutsDialog />
                <ReportDialog />
                <UndoKey />
              </SignedIn>
            </Loaded>
            <AppToaster />
          </NameCardSlot.Provider>
        </TooltipProvider>
      </AddressTheme>
    </QueryClientProvider>
  )
}

/** What only someone signed in sees: the overlays over the app. */
function SignedIn({ children }: { children: React.ReactNode }) {
  const { user } = useSession()
  return user ? children : null
}
