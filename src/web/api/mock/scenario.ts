import { ApiError } from '../errors'
import { isPageRead, type FootnoteApiMethod } from '../client'
import { storageKey } from '@/lib/brand'
import type { ObsState } from '@/model/observability'

// What can go wrong, made reviewable, as the mock binding plays it. The app passes the address to
// the mock on every move (ScenarioSync in App.tsx), and the mock reads its review flags from it:
//
// - ?state=loading keeps a page's own load waiting until the address changes.
// - ?state=failed makes a page's load fail on its first try, so Retry brings it back, and each kind
//   of write (Publish, Save, a decision, a toggle) fail on its first try too.
// - ?state=offline takes the app offline: nothing is sent. The browser going offline counts too.
// - ?slow=1, or the Slow network switch in Help, makes each page's first load wait 900ms and every
//   send take 1.5s instead of 0.6s.
// - ?loop=1 answers a typed question in Ask as Ask's loop does, so the chat is kept with its answers.
// - ?decide=fail fails each Inbox card's first save, ?bulk=fail the first change to many rows.
// - ?publish=fail refuses each suggestion's first Publish in the review, as the service refuses
//   one another owner is reviewing, so the row the review moved on from says why.
// - ?replay=fail fails each Observability topic's first replay, so the answer panel's failed read
//   can be seen, and Retry brings it back.
// - ?shared=fail&read=inbox,library fails each shared read it names (the names
//   are in SHARED_READS), as the service failing one of the reads every screen shares, so the
//   screen that shows it says so in its own frame. It fails each time, as a service that is down
//   does, until Try again is pressed (retried). ?shared=hold&read=session leaves the read
//   without an answer, as a service that is slow to answer does.
// - ?change=fail has someone else save a connected tool's settings just before its first change
//   is sent, so that change is refused as a conflict.
//
// Integrations keep their own ?state for a sync, and Observability its own for its data, so only
// offline counts there. Only the reads a screen's loading state shows (pageReads) wait or fail
// with ?state; a shared read fails only when ?shared=fail names it. The http binding has none of
// this.

export type Fault = 'loading' | 'failed' | 'offline' | null

/** How long a page's first load waits with Slow network on. */
export const SLOW_LOAD = 900
/** A load tried again after it failed: the round trip the person sees. */
export const RETRY_TIME = 700
/** How long a write (Publish, Save, a decision) takes: a little longer with Slow network on. */
export const sendTime = (slow: boolean) => (slow ? 1500 : 600)

/** The shared reads ?shared=fail&read= can name, by the short name the address uses. */
export const SHARED_READS = {
  session: 'getSession',
  workspace: 'getWorkspace',
  vocabulary: 'getVocabulary',
  library: 'getLibrary',
  comments: 'getComments',
  definitions: 'getDefinitions',
  inbox: 'getInbox',
  reviews: 'getReviews',
  'saved-questions': 'getSavedQuestions',
  alerts: 'getAlerts',
  'saved-views': 'getSavedViews',
  'ask-examples': 'getAskExamples',
  chats: 'listChats',
  settings: 'getSettings',
  'agent-connections': 'listAgentConnections',
} as const satisfies Record<string, FootnoteApiMethod>

/** The request id a failed shared read carries, which the error page shows. */
export const SHARED_FAIL_ID = 'req_01SHAREDFAIL'

export type Address = { path: string; query: Record<string, string | undefined> }

const SLOW_KEY = storageKey('slow-network')
const readSlow = () => {
  try {
    return localStorage.getItem(SLOW_KEY) === '1'
  } catch {
    return false
  }
}

const parts = (path: string) => path.split('/').filter(Boolean)

/** The fault an address sets: Integrations and Observability keep `state` for their own data. */
export function faultOf({ path, query }: Address): Fault {
  const s = query.state
  const [first, second] = parts(path)
  if ((first === 'settings' && second === 'integrations') || first === 'observability')
    return s === 'offline' ? 'offline' : null
  return s === 'loading' || s === 'failed' || s === 'offline' ? s : null
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createScenario() {
  let address: Address = { path: '/', query: {} }
  let fault: Fault = null
  let slowSwitch = readSlow()
  /** Page loads already made this visit: a second one is a background refresh, which never waits. */
  const loaded = new Set<string>()
  /** Page loads that failed: the next try takes a round trip. */
  const failed = new Set<string>()
  /** Page loads and kinds of send that already failed once under a fault flag. */
  const failedOnce = new Set<string>()
  /** The shared reads ?shared=fail names that Try again has read since: they answer again. */
  const tried = new Set<string>()
  /** Loads waiting for ?state=loading to go. */
  let waiting: (() => void)[] = []
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((l) => l())

  const slow = () => slowSwitch || address.query.slow === '1'
  const offline = () => fault === 'offline'

  return {
    /** The address the app is at. Says whether what the binding answers may have changed. */
    setAddress(next: Address): { fault: boolean; data: boolean } {
      const before = fault
      const flagsBefore = this.dataFlags()
      if (next.query.shared !== address.query.shared || next.query.read !== address.query.read)
        tried.clear()
      address = next
      fault = faultOf(next)
      if (before === 'loading' && fault !== 'loading') {
        const go = waiting
        waiting = []
        go.forEach((resume) => resume())
      }
      if (before !== fault) {
        failedOnce.clear()
        notify()
      }
      return { fault: before !== fault, data: this.dataFlags() !== flagsBefore }
    },
    address: () => address,
    /**
     * The review flags that change what the mock answers rather than whether it answers: a new one
     * means every read may have changed.
     */
    dataFlags() {
      const q = address.query
      return JSON.stringify([this.obsState(), q.quality, q.connect, q.loop, q.origin, q.check])
    },
    /** Observability's own review flag: ?state=empty (nothing connected), quiet (under 5), busy. */
    obsState(): ObsState {
      const s = address.query.state
      return parts(address.path)[0] === 'observability' &&
        (s === 'empty' || s === 'quiet' || s === 'busy')
        ? s
        : 'normal'
    },
    offline,
    slow,
    /** Whether a flag is on that plays a page's own load, so that it can be seen. */
    showsLoads: () => slow() || fault !== null,
    setSlow: (on: boolean) => {
      slowSwitch = on
      loaded.clear()
      try {
        localStorage.setItem(SLOW_KEY, on ? '1' : '0')
      } catch {
        // Private windows can refuse storage; the switch still works for this visit.
      }
      notify()
    },
    slowSwitch: () => slowSwitch,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    /** A read as the scenario plays it: a page's own load may wait or fail; any other read answers. */
    async read<T>(method: FootnoteApiMethod, key: string, run: () => T): Promise<T> {
      if (isPageRead(method)) {
        const id = `${method}:${key}`
        if (fault === 'loading') await new Promise<void>((resume) => waiting.push(resume))
        if (fault === 'failed' && !failedOnce.has(id)) {
          failedOnce.add(id)
          failed.add(id)
          throw new ApiError('failed', "Couldn't load this.", { status: 500 })
        }
        if (failed.delete(id)) await wait(RETRY_TIME)
        else if (slow() && !loaded.has(id)) await wait(SLOW_LOAD)
        loaded.add(id)
      }
      return run()
    },

    /** The shared reads ?shared=fail names, as the methods that read them. */
    namedShared(flag: 'fail' | 'hold' = 'fail'): string[] {
      if (address.query.shared !== flag) return []
      return (address.query.read ?? '')
        .split(',')
        .flatMap((n) => (SHARED_READS as Record<string, string>)[n.trim()] ?? [])
    },
    /**
     * Whether ?shared=fail names this shared read, and Try again has not read it since: it fails
     * every time until then, as a service that is down does, however many screens ask.
     */
    failsShared(method: FootnoteApiMethod): boolean {
      return this.namedShared().includes(method) && !tried.has(method)
    },
    /** Whether ?shared=hold names this shared read: it never answers. */
    holdsShared(method: FootnoteApiMethod): boolean {
      return this.namedShared('hold').includes(method)
    },
    /** Try again was pressed: the service is back for the reads ?shared=fail names. */
    retried() {
      for (const method of this.namedShared()) tried.add(method)
    },

    /** Whether a ?<flag>=fail address fails this kind of change: once, on its first try. */
    failsOnce(flag: 'decide' | 'bulk' | 'replay' | 'change', key = ''): boolean {
      const kind = `${flag}:${key}`
      if (address.query[flag] !== 'fail' || failedOnce.has(kind)) return false
      failedOnce.add(kind)
      return true
    },

    /**
     * A send as the scenario plays it: refused offline, as long as a send takes, and with a fault
     * flag the first one of its kind fails (`key` names the kind: a card for ?decide=fail), as a
     * refusal in the service's words when it has one (`refusal`). The flags are those of the
     * address it was sent from: a screen may move on before the answer. A quick send takes no time
     * unless a flag plays sends.
     */
    async send<T>(
      method: FootnoteApiMethod,
      run: () => T,
      options: {
        key?: string
        flag?: 'decide' | 'bulk' | 'publish'
        refusal?: string
        quick?: boolean
      } = {},
    ): Promise<T> {
      if (offline()) throw new ApiError('unanswered', "You're offline.")
      const kind = `${method}:${options.key ?? ''}`
      const flag = options.flag !== undefined && address.query[options.flag] === 'fail'
      const fails = (fault === 'failed' || flag) && !failedOnce.has(kind)
      if (fails) failedOnce.add(kind)
      // A quick write (a toggle, a mark) answers at once unless a flag asks to see sends play.
      if (!options.quick || slow() || fault !== null) await wait(sendTime(slow()))
      if (fails)
        throw flag && options.refusal
          ? new ApiError('conflict', options.refusal)
          : new ApiError('failed', "Couldn't save that.", { status: 500 })
      return run()
    },
  }
}

export type Scenario = ReturnType<typeof createScenario>
