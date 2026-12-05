import { describe, expect, it } from 'vitest'
import {
  claimFindings,
  claimSources,
  contractedStart,
  contractOf,
  renderedWords,
  type Lead,
} from '../../src/server/modules/answer/loop-contract.ts'

/*
  The answer contract (src/server/modules/answer/loop-contract.ts): the model's words read as
  claims tied to the items they cite, held to code's lead and to their sources, and rendered from
  the lead and the claims kept. On an invented workspace (a support team's two refund rules that
  disagree), so nothing here is the demo week's.
*/

const refundsOver = {
  id: 'itm_refund0001',
  title: 'Refunds over 500 need a second approver',
  summary: 'From 1 March 2026 a refund over 500 euros needs a second approver in Billing.',
  when: 'from 1 Mar 2026',
  disagreesWith: ['itm_refund0002'],
}
const refundsAll = {
  id: 'itm_refund0002',
  title: 'Every refund needs a second approver',
  summary: 'From 14 April 2026 every refund needs a second approver, whatever its size.',
  when: 'from 14 Apr 2026',
  disagreesWith: ['itm_refund0001'],
}
const read = { state: 'conflict', items: [refundsOver, refundsAll], found: 2 }
const sources = claimSources([read], ['should we trust the refund numbers?'])
const verdict: Lead = {
  kind: 'verdict',
  words: 'Nothing written gives a verdict on that, and Ask gives none of its own.',
}

describe('the claims', () => {
  it('reads each sentence as a claim with the items it cites and what it does', () => {
    const contract = contractOf(
      'Two rules disagree. One needs a second approver over 500 euros [itm_refund0001]. Use the newer one.',
      null,
    )
    expect(contract.claims).toEqual([
      { words: 'Two rules disagree.', items: [], act: 'states' },
      {
        words: 'One needs a second approver over 500 euros [itm_refund0001].',
        items: ['itm_refund0001'],
        act: 'states',
      },
      { words: 'Use the newer one.', items: [], act: 'advises' },
    ])
  })

  it('reads a first claim that only says what the lead says as said again', () => {
    const contract = contractOf(
      'Nothing written says whether the refund numbers can be trusted. Two rules disagree [itm_refund0001] [itm_refund0002].',
      verdict,
    )
    expect(contract.claims.map((c) => c.act)).toEqual(['restates', 'states'])
  })

  it('reads a verdict, a side and a prediction in Ask’s own voice, and leaves an item’s words to it', () => {
    const acts = (text: string) => contractOf(text, null).claims.map((c) => c.act)
    expect(acts('Not clearly. The newer rule is the right one.')).toEqual(['verdict', 'sides'])
    expect(acts('The second approver rule will stay.')).toEqual(['predicts'])
    expect(acts('The newer rule says it will stay [itm_refund0002].')).toEqual(['states'])
    expect(acts('No item says which applies.')).toEqual(['states'])
    expect(acts('Ask cannot say which rule is the right one.')).toEqual(['states'])
  })
})

describe('what is left out', () => {
  it('leaves out what contradicts the lead, cited or not', () => {
    const contract = contractOf(
      'It is not safe to use them yet [itm_refund0001]. Two rules disagree [itm_refund0001] [itm_refund0002]. For refunds, check which rule applies first.',
      verdict,
    )
    expect(claimFindings(contract, sources).map((f) => [f.claim.words, f.kind])).toEqual([
      ['It is not safe to use them yet [itm_refund0001].', 'lead'],
      ['For refunds, check which rule applies first.', 'lead'],
    ])
  })

  it('leaves out advice in Ask’s own voice that cites nothing, but not a how-to from the help', () => {
    const contract = contractOf('Two rules disagree. You should ask Billing which one holds.', null)
    expect(claimFindings(contract, sources).map((f) => f.kind)).toEqual(['advice'])
    const help = claimSources([read], [], true)
    expect(claimFindings(contractOf('Open the item and press Publish.', null), help)).toEqual([])
  })

  it('holds a claim to the items it cites: a title it quotes, a number another item holds', () => {
    const quoted = contractOf(
      '“Every refund needs a second approver” applies from 1 March 2026 [itm_refund0001].',
      null,
    )
    expect(claimFindings(quoted, sources).map((f) => f.kind)).toEqual(['source'])
    const borrowed = contractOf('A second approver is needed from 14 April [itm_refund0001].', null)
    expect(claimFindings(borrowed, sources)[0]?.why).toBe(
      'it gives 14, which the items it cites do not hold',
    )
    const right = contractOf(
      'A refund over 500 euros needs a second approver from 1 March 2026 [itm_refund0001].',
      null,
    )
    expect(claimFindings(right, sources)).toEqual([])
  })

  it('takes a number a read counted, or the person wrote, as no item’s', () => {
    const counted = contractOf('Both of the 2 items found disagree [itm_refund0001].', null)
    expect(claimFindings(counted, sources)).toEqual([])
  })
})

describe('the words shown', () => {
  it('renders the lead, then the claims kept, counting each left out', () => {
    const text =
      'Nothing written says whether they can be trusted. It is not safe to use them yet. Two rules disagree [itm_refund0001] [itm_refund0002].'
    const contract = contractOf(text, verdict)
    expect(renderedWords(text, contract, claimFindings(contract, sources))).toEqual({
      text: `${verdict.words} Two rules disagree [itm_refund0001] [itm_refund0002].`,
      left: 1,
    })
  })

  it('puts a list after the lead in a paragraph of its own, and the lead alone when nothing is kept', () => {
    const list = '- Refunds over 500 need a second approver [itm_refund0001]'
    expect(renderedWords(list, contractOf(list, verdict), []).text).toBe(
      `${verdict.words}\n\n${list}`,
    )
    const none = 'It is not safe to use them.'
    const contract = contractOf(none, verdict)
    expect(renderedWords(none, contract, claimFindings(contract, sources))).toEqual({
      text: verdict.words,
      left: 1,
    })
  })

  it('drops the confirm note when the model’s own words say no', () => {
    const lead: Lead = { kind: 'confirm', words: 'Yes: read again just now, it still holds.' }
    expect(contractOf('Yes. Two rules disagree.', lead).claims[0]?.act).toBe('restates')
    expect(contractOf('No, one of them was archived.', lead).lead).toBeNull()
  })

  it('shows, while the model writes, only the start the contract keeps whole', () => {
    const done = 'Two rules disagree [itm_refund0001]. It is not safe to use them. More follows.'
    expect(contractedStart(done, verdict, sources)).toBe('Two rules disagree [itm_refund0001].')
    expect(contractedStart(done, null, sources)).toBe(done)
    // A first claim that only says the lead again is left out as the words are drawn, not held.
    const restated = 'Nothing written says whether they can be trusted. Two rules disagree.'
    expect(contractedStart(restated, verdict, sources)).toBe(restated)
    expect(renderedWords(restated, contractOf(restated, verdict), []).text).toBe(
      `${verdict.words} Two rules disagree.`,
    )
  })
})
