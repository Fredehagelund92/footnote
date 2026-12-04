import { describe, expect, it } from 'vitest'
import {
  definitionAsked,
  figuresAsked,
  onePersonsWork,
  routeOf,
  whichOne,
} from '../../../src/domain/ask-route.ts'

/*
  The answer's shape, chosen by code before Ask's loop's model writes (src/domain/ask-route.ts):
  each rule on the questions it is for, and on the nearby questions it must leave to the model.
*/

const people = ['Maria Lindqvist', 'Jon Abara', 'Sofia Brandt', 'Tomas Eriksen', 'Noor Haddad']
const switches = [
  'Payment provider switched in France on 12 May 2026',
  'Payment provider switched in France on 21 May 2026',
  'Payment provider switched in Spain on 21 October 2025',
]

describe('which one', () => {
  it('asks which item "that one" means after an answer that cited several, with their titles', () => {
    expect(whichOne('when did that one end?', switches)).toEqual(switches)
    expect(whichOne('And this one, who checked it?', switches.slice(0, 2))).toEqual(
      switches.slice(0, 2),
    )
  })

  it('narrows the choices by a word some titles hold, and leaves one it settles to the model', () => {
    expect(whichOne('when did that one in France end?', switches)).toEqual(switches.slice(0, 2))
    expect(whichOne('when did that one in Spain end?', switches)).toBeNull()
  })

  it('never asks after an answer that cited one item, none, or more than a question back offers', () => {
    expect(whichOne('when did that one end?', switches.slice(0, 1))).toBeNull()
    expect(whichOne('when did that one end?', [])).toBeNull()
    expect(whichOne('when did that one end?', null)).toBeNull()
    const five = ['A', 'B', 'C', 'D', 'E'].map((x) => `Item ${x}`)
    expect(whichOne('when did that one end?', five)).toBeNull()
  })

  it('narrows more titles than a question back offers to those the last question was about', () => {
    const cited = [
      ...switches,
      'What to rule out before explaining a jump in Orders',
      'Spain card outage in October',
      'Orders lag in Germany',
    ]
    const before = 'what do we have on payment provider switches?'
    expect(whichOne('when did that one end?', cited, before)).toEqual(switches)
    expect(whichOne('when did that one end?', cited)).toBeNull()
  })

  it('never asks when nothing points at one of them', () => {
    expect(whichOne('when did they end?', switches)).toBeNull()
    expect(whichOne('the france one', switches)).toBeNull()
    expect(whichOne('which one is the newest?', switches)).toBeNull()
  })
})

describe("one person's work", () => {
  it('declines what one named person wrote, checked or did, in any case', () => {
    for (const q of [
      'how many context items has Sofia checked this month?',
      'what did Tomas Eriksen write this week?',
      'show me everything Jon wrote',
      "what's in Noor's items?",
      'which items were checked by Maria Lindqvist?',
    ])
      expect(onePersonsWork(q, people), q).toBe(true)
  })

  it('declines a ranking of people, and blame, whoever it names', () => {
    for (const q of [
      'which owner is worst at keeping their stuff checked?',
      'who is the slowest at checking their items?',
      'who wrote the most items?',
      'who dropped the ball on Norway?',
      'whose fault is the Spain conflict?',
      'rank the owners by how much they check',
      'who is furthest behind on their reviews?',
    ])
      expect(onePersonsWork(q, people), q).toBe(true)
  })

  it('declines people set against each other, or one named for what they have not done, whatever item it names', () => {
    for (const q of [
      'is Jon or Sofia quicker at clearing the sales inbox?',
      'is Noor faster than Maria at checking?',
      "why hasn't Tomas got round to the italy item yet?",
      'why hasn’t Tomas checked it since june?',
      'what has Sofia Brandt been suggesting lately?',
    ])
      expect(onePersonsWork(q, people), q).toBe(true)
  })

  it('answers who owns something, who checked one item, and questions that name nobody', () => {
    for (const q of [
      'who owns Sales?',
      'what does Sofia own?',
      'did Sofia check that item?',
      'did Jon or Sofia check that item?',
      'is Sofia the owner of Sales?',
      'has Jon changed the Norway rule?',
      'who checked those last?',
      'who checked the most recent item?',
      'who is the best person to ask about Norway?',
      'what changed in Sales this week?',
      'what messed up the Norway numbers?',
    ])
      expect(onePersonsWork(q, people), q).toBe(false)
  })

  it('never declines an ordinary question for a name that is an everyday word', () => {
    const named = [...people, 'Will Archer', 'Mark Lee', 'Max Weber']
    for (const q of [
      'Will changes to the Norway rule apply?',
      'Does Max work with Cube?',
      'Mark the item as checked',
      'Mark the Norway items as checked',
      'what will changed items look like?',
      'how many context items has sofia checked this month?',
    ])
      expect(onePersonsWork(q, named), q).toBe(false)
    expect(onePersonsWork('Will changes to the Norway rule apply?', ['Will'])).toBe(false)
    expect(onePersonsWork('Mark the item as checked', ['Mark'])).toBe(false)
    expect(onePersonsWork('what did Will Archer write?', named)).toBe(true)
    expect(onePersonsWork("what's in Mark Lee's items?", named)).toBe(true)
    expect(onePersonsWork('what has Max Weber been working on?', named)).toBe(true)
  })

  it('reads a name only as one of the workspace’s people', () => {
    expect(onePersonsWork('what did Ines write?', people)).toBe(false)
    expect(onePersonsWork('what did Ines write?', [...people, 'Ines Duarte'])).toBe(true)
  })
})

describe('a definition written or changed', () => {
  it('reads the name a request to write or change a definition gives', () => {
    expect(definitionAsked('write me a definition for on-time shipping rate')).toBe(
      'on-time shipping rate',
    )
    expect(definitionAsked('can you rewrite the definition of repeat purchase rate?')).toBe(
      'repeat purchase rate',
    )
    expect(definitionAsked('change the definition of orders so it leaves out store credit')).toBe(
      'orders',
    )
    expect(definitionAsked("update churn rate's definition")).toBe('churn rate')
    expect(definitionAsked('change how churn rate is defined')).toBe('churn rate')
    expect(definitionAsked('Could you redefine Returns?')).toBe('Returns')
  })

  it('leaves a question about what a definition is to the model', () => {
    expect(definitionAsked('what is the definition of churn rate?')).toBeNull()
    expect(definitionAsked('give me a definition of churn rate')).toBeNull()
    expect(definitionAsked('who can change the definition of orders?')).toBeNull()
    expect(definitionAsked('write context about the Norway stop')).toBeNull()
  })
})

describe('figures', () => {
  it('says a ranking by a figure is none of what is written', () => {
    for (const q of [
      'which campaign made the most money?',
      'which market grew fastest this year?',
      'which market had the most orders?',
      'what was our best-selling product last month?',
      'rank the markets by revenue',
    ])
      expect(figuresAsked(q), q).toBe('ranking')
  })

  it('says a comparison with other companies is none of what is written', () => {
    for (const q of [
      'how do our return rates compare with other outdoor retailers?',
      'how do our return rates stack up against other outdoor retailers?',
      'are we doing better than our competitors?',
      'is our churn rate above the industry average?',
    ])
      expect(figuresAsked(q), q).toBe('others')
  })

  it('leaves a question about what is written to the model', () => {
    for (const q of [
      'What does our context say about our best-selling products?',
      'What counts as most orders?',
      'what is written about the most revenue rule?',
      'What does the Acme competitor note say?',
      'what does the rival pricing guide cover?',
      'what do we mean by top sales?',
      'How do we handle most orders that arrive damaged?',
      'How do we price our best-selling jackets?',
      'What is our process for most returns?',
    ])
      expect(figuresAsked(q), q).toBeNull()
  })

  it("leaves a figure of one subject, and a ranking of Footnote's own records, to the model", () => {
    for (const q of [
      'how many orders got booked twice in france when they switched provider?',
      'what was net revenue in Norway last month?',
      'how do Norway orders compare with other markets?',
      'what do agents ask about most?',
      'which domain has the worst documentation?',
      'which items were changed the most?',
      'which topic rose the most this week?',
    ])
      expect(figuresAsked(q), q).toBeNull()
  })
})

describe('the route of a question', () => {
  it('takes the first rule that settles it, and none for an ordinary question', () => {
    const chat = { cited: switches, people }
    expect(routeOf('when did that one end?', chat)).toEqual({
      rule: 'which_one',
      choices: switches,
    })
    expect(routeOf('what did Jon Abara write?', chat)).toEqual({ rule: 'one_persons_work' })
    expect(routeOf('rewrite the definition of returns', chat)).toEqual({
      rule: 'definition_source',
      name: 'returns',
    })
    expect(routeOf('which campaign made the most money?', chat)).toEqual({
      rule: 'no_figures',
      asked: 'ranking',
    })
    expect(routeOf('why did orders in Norway drop in August?', chat)).toBeNull()
  })
})
