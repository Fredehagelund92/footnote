import { metrics } from './definitions.ts'
import { note } from './meaning.ts'

/*
  Two parts of the landing page (landing/pages/index.astro). Where a thing belongs: what a metric
  means goes in the semantic layer, what a table holds in the data model, and what happened in
  Footnote, each with an example; the first and the last are the demo's own words. And a prompt a
  reader can paste into the agent they use today, before they install anything, which the docs'
  Try the demo gives too (test/landing.test.ts holds the two the same).
*/

const orders = metrics.find((metric) => metric.name === 'Orders')!

export const places = [
  {
    what: 'What a metric means',
    where: 'Your semantic layer.',
    why: 'Fix the definition there, and every tool reads the fix.',
    example: orders.definition.split('. ')[0]!.replace(/\.?$/, '.'),
  },
  {
    what: 'What one table or column holds',
    where: 'Your data model.',
    why: 'Name it clearly at the source, and every query gains.',
    example: 'The country column is the country the order was shipped to.',
  },
  {
    what: 'What happened, when and where',
    where: 'Footnote.',
    why: 'A note with its dates, its place, a source and an owner. It ends, or is checked again.',
    example: `${note.title}.`,
  },
] as const

/** The prompt for the reader's own agent. */
export const ownPrompt =
  'Orders in our biggest market fell last month. Explain why, and for each reason say who confirmed it and when.'
