/*
  The three arms of the drivers test (docs/evaluations.md, "The agent answerers"): what the outside
  agent gets of drivers in get_context's reply. The service holds the lab switch (FOOTNOTE_LAB_DRIVERS):
  with it off the reply is today's, and with it on every reply that has drivers carries them in a
  part of its own (FR-150). The arms are made of that and nothing the product ships:

    off  the switch off: today's get_context
    a    the switch on: the drivers part in every reply that has one, as the service gives it
    d    the switch on, and the part held back: the reply carries one line saying how many drivers
         there are, and the whole part only when the agent passes `related_metrics: true`, a field
         the harness adds to the tool as the shape of drivers D6 would ship

  Nothing here is in the product: the opt-in is the harness's, so the test measures whether the
  shape would help before the product takes it on.
*/

export const ARMS = ['off', 'd', 'a'] as const
export type Arm = (typeof ARMS)[number]

export const armNames: Record<Arm, string> = {
  off: "Off: today's get_context",
  d: 'D: the count line, the drivers on related_metrics: true',
  a: 'A: the drivers in every reply that has them',
}

/** Whether Footnote's service runs with the lab switch on for an arm. */
export const switchOn = (arm: Arm) => arm !== 'off'

/** The sentence arm D adds to get_context's description, and the field's own words. */
export const RELATED_SENTENCE =
  'Pass related_metrics: true only when the person asks why a metric moved or what affects it: the reply then also tells how the owners say other metrics move this one.'

type ToolListing = { name: string; description?: string; inputSchema: unknown }

/** A tool as arm D offers it: get_context with the `related_metrics` field, any other as it is. */
export function toolFor(arm: Arm, tool: ToolListing): ToolListing {
  if (arm !== 'd' || tool.name !== 'get_context') return tool
  const schema = tool.inputSchema as { properties?: Record<string, unknown> }
  return {
    ...tool,
    description: `${tool.description ?? ''} ${RELATED_SENTENCE}`.trim(),
    inputSchema: {
      ...schema,
      properties: {
        ...schema.properties,
        related_metrics: {
          type: 'boolean',
          description:
            'true to also get how the owners say other metrics move the asked ones. Leave out for a question about what a figure was.',
        },
      },
    },
  }
}

/** What an agent sent, as the service takes it (the harness's field removed), and whether it opted in. */
export function inputFor(arm: Arm, tool: string, input: unknown) {
  if (arm !== 'd' || tool !== 'get_context' || !input || typeof input !== 'object')
    return { input, optedIn: false }
  const { related_metrics: asked, ...rest } = input as Record<string, unknown>
  return { input: rest, optedIn: asked === true }
}

/** The drivers a reply holds: those it moves and is moved by, as the service tells them. */
const driversIn = (reply: Record<string, unknown>) => {
  const part = reply.drivers
  if (!part || typeof part !== 'object') return 0
  const { moved_by: by, moves } = part as { moved_by?: unknown[]; moves?: unknown[] }
  return (by?.length ?? 0) + (moves?.length ?? 0)
}

/**
 * A reply as an arm gives it. Off and A are the service's own reply (the switch decides). D keeps
 * the drivers part only for an agent that opted in; otherwise it says in one line how many there
 * are and how to ask for them.
 */
export function replyFor(arm: Arm, tool: string, reply: unknown, optedIn: boolean): unknown {
  if (arm !== 'd' || tool !== 'get_context' || !reply || typeof reply !== 'object') return reply
  const whole = reply as Record<string, unknown>
  const count = driversIn(whole)
  if (optedIn || !count) return reply
  const { drivers: _held, ...rest } = whole
  return {
    ...rest,
    drivers_available: {
      count,
      note: `Owners wrote how ${count} other metric${count === 1 ? '' : 's'} relate to the metrics asked. They are not part of this answer. Pass related_metrics: true only when the person asks why a metric moved or what affects it.`,
    },
  }
}
