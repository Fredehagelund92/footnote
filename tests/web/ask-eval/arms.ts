/*
  The three arms of the drivers test (docs/evaluations.md, "The agent answerers"): what the outside
  agent gets of drivers in get_context's reply. The product ships arm D: the reply carries one line
  saying how many drivers there are, and the drivers themselves only when the agent passes
  `related_metrics: true` (FR-150). The other two arms are made of that by the harness, so the test
  can still be run against what D replaced:

    off  today's get_context before drivers: the field and its sentence are not offered, and the
         reply is cut of the drivers part and the count line
    a    the drivers part in every reply that has one: the field is not offered, and the harness
         passes `related_metrics: true` for the agent
    d    the product as it is: the field and its sentence are offered, and the service gives the
         count line, and the drivers on related_metrics: true
*/

import { relatedSentence } from '../../../src/server/mcp/tools.ts'

export const ARMS = ['off', 'd', 'a'] as const
export type Arm = (typeof ARMS)[number]

export const armNames: Record<Arm, string> = {
  off: "Off: today's get_context",
  d: 'D: the count line, the drivers on related_metrics: true',
  a: 'A: the drivers in every reply that has them',
}

type ToolListing = { name: string; description?: string; inputSchema: unknown }

/** A tool as an arm offers it: arm D as the service lists it, the others without the field. */
export function toolFor(arm: Arm, tool: ToolListing): ToolListing {
  if (arm === 'd' || tool.name !== 'get_context') return tool
  const schema = tool.inputSchema as { properties?: Record<string, unknown> }
  const { related_metrics: _field, ...properties } = schema.properties ?? {}
  return {
    ...tool,
    description: (tool.description ?? '').replace(` ${relatedSentence}`, ''),
    inputSchema: { ...schema, properties },
  }
}

/** What an agent sent, as the service takes it, and whether it passed `related_metrics: true`. */
export function inputFor(arm: Arm, tool: string, input: unknown) {
  if (tool !== 'get_context' || !input || typeof input !== 'object')
    return { input, optedIn: false }
  const { related_metrics: asked, ...rest } = input as Record<string, unknown>
  if (arm === 'a') return { input: { ...rest, related_metrics: true }, optedIn: false }
  if (arm === 'off') return { input: rest, optedIn: false }
  return { input, optedIn: asked === true }
}

/**
 * A reply as an arm gives it. D and A are the service's own reply (the field decides); Off leaves
 * out the drivers part and the count line.
 */
export function replyFor(arm: Arm, tool: string, reply: unknown): unknown {
  if (arm !== 'off' || tool !== 'get_context' || !reply || typeof reply !== 'object') return reply
  const { drivers: _told, drivers_available: _count, ...rest } = reply as Record<string, unknown>
  return rest
}
