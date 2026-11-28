import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api'
import { agentConnectionsQuery, connectReviewQuery } from '@/api/queries'
import { CHECK_MS, HINT_MS, phaseAt, STOP_MS, type LivePhase, type Via } from '@/lib/connect'
import { useMe } from '@/lib/workspace'

// The live line's state, shared by Connect an agent and the Connect your AI bar: after a copy or a
// quick link it asks every few seconds whether an agent signed in since the wait began.

/** The name an agent reports when it signs in; a pasted prompt is most often run in Claude Code. */
const AGENT_OF: Record<Via, string> = {
  prompt: 'Claude Code',
  'claude-code': 'Claude Code',
  'claude-app': 'Claude',
  cursor: 'Cursor',
  vscode: 'VS Code',
  codex: 'Codex',
  chatgpt: 'ChatGPT',
  other: 'ChatGPT',
}

/** `asks`: a wait the person started, so the page asks whether an agent signed in; a review state waits for nobody. */
export type Live = { phase: LivePhase; via: Via; started: number; asks?: boolean; agent?: string }

/** A state from the review flag: it waits for nobody, so each state stays until acted on. */
function fromFlag(flag?: LivePhase): Live {
  const now = Date.now()
  return {
    phase: flag ?? 'idle',
    via: 'prompt',
    started: flag === 'hint' ? now - HINT_MS : now,
    agent: 'Claude Code',
  }
}

/**
 * The live line's state: every few seconds it asks whether an agent signed in since the wait began
 * (in the mock, one signs in 8 seconds after a copy), and a review address shows any state.
 * `start` takes how the wait began and, where that does not say it, the agent expected.
 */
export function useLive() {
  const me = useMe()
  const queryClient = useQueryClient()
  const flag = useQuery(connectReviewQuery()).data ?? undefined
  const [live, setLive] = React.useState<Live>(() => fromFlag(flag))
  // A new review flag starts that state over, during render rather than after it.
  const [shownFlag, setShownFlag] = React.useState(flag)
  if (flag !== shownFlag) {
    setShownFlag(flag)
    setLive(fromFlag(flag))
  }

  const waiting = live.phase === 'waiting' || live.phase === 'hint'
  React.useEffect(() => {
    if (!waiting) return
    const check = async () => {
      const elapsed = Date.now() - live.started
      const answer =
        live.asks && elapsed < STOP_MS
          ? await api.checkConnect({ since: live.started, agent: live.agent ?? 'Claude Code' })
          : { state: 'waiting' as const }
      const phase: LivePhase =
        answer.state === 'connected' || answer.state === 'declined'
          ? answer.state
          : phaseAt(elapsed)
      // The list is read again before the line says so, so whatever reads it next already counts the agent.
      if (phase === 'connected')
        await queryClient.invalidateQueries({ queryKey: agentConnectionsQuery().queryKey })
      // The agent that signed in, or was declined, as it named itself.
      const agent = 'agent' in answer && answer.agent ? answer.agent : undefined
      setLive((l) => (l.phase === phase ? l : { ...l, phase, ...(agent ? { agent } : {}) }))
    }
    const t = setInterval(() => void check(), CHECK_MS)
    return () => clearInterval(t)
  }, [waiting, live, queryClient])

  const start = (via: Via, agent = AGENT_OF[via]) =>
    setLive({ phase: 'waiting', via, started: Date.now(), asks: true, agent })
  return { live, start, again: () => start(live.via, live.agent), me: me.name }
}
