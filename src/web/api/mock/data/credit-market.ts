import { browserDemo } from '../browser-demo'

/**
 * Where the store credit conflict is: two owners of Sales disagree on whether orders there count
 * store credit. In the mock's own world it is Norway, as the golden set and the Ask evaluation
 * have it. The browser demo (../browser-demo.ts) tells the demo's present as the service seeds it
 * (docs/design/demo-world.md, section 14): the conflict is about the United Kingdom, so orders in
 * Norway in October 2026 read Checked, with the customs rule first, as the README says.
 */
export const creditMarket = browserDemo
  ? { name: 'United Kingdom', said: 'the United Kingdom', slug: 'united-kingdom' }
  : { name: 'Norway', said: 'Norway', slug: 'norway' }

/** Where, as a sentence says it: "in the United Kingdom". */
export const inCreditMarket = `in ${creditMarket.said}`
