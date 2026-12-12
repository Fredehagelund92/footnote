import { DEMO_TODAY } from '@/lib/today'
import { kindLabel } from '@/model/items'
import { ASK_SOMEONE, UPDATE_IT, type InboxCard, type Waiting } from '@/model/inbox'
import { factById, facts } from './world'
import { spainDraft } from './drafts'
import { reviews } from './review'
import { DEMO_DEFINITIONS, demoTool } from './integrations'
import { alertCardWords } from '@domain/alerts'
import { creditMarket } from './credit-market'
import { browserDemo } from '../browser-demo'

/**
 * This week's questions from agents, as counts: what is kept about them (no question text, no
 * names). The Inbox says it in one quiet sentence, including when nothing needs you. In the
 * browser demo the 9 about orders in Spain found what the seeded demo has written for them.
 */
export const week = {
  asked: 142,
  askedAtLeast: 142,
  askedToday: false,
  found: browserDemo ? 126 : 117,
  nothing: browserDemo ? 16 : 25,
  mostAbout: 'Orders in Spain',
}

/**
 * The cards the browser demo leaves out, as the seeded demo has none like them: agents found what
 * is written for orders in Spain, and the returns note is not due (world.ts).
 */
const notSeeded = new Set(browserDemo ? ['gap-spain', 'check-returns'] : [])

const unitsSold = factById('itm_s90n5xps')!
const campaign = factById('itm_eprlkrz2')!

const allCards: InboxCard[] = [
  {
    id: 'sug-ines',
    type: 'suggestion',
    domain: 'sales',
    when: 'Today, 09:12',
    title: 'Units sold excludes test accounts',
    line: 'A change from Ines Duarte, from a chat.',
    detail:
      "340 test accounts instead of 312, and the returns team's 28 accounts left out from 1 October.",
    primary: 'Review',
    secondary: [],
    factId: unitsSold.id,
    suggestion: {
      factId: unitsSold.id,
      from: 'Ines Duarte',
      via: 'a chat',
      on: '22 Oct 2026',
      note: 'The returns team started its own test accounts in October. They were counted until last week.',
      changes: [
        {
          label: 'What agents should know',
          before: unitsSold.summary,
          after:
            'Units sold in Norway leaves out the 340 accounts our teams use to test the webshop. From 29 May 2026 the test accounts of the new app are left out too. From 1 October 2026 the 28 accounts the returns team uses to test refunds are left out as well.',
        },
        { label: 'Kind', before: kindLabel.note, after: kindLabel.note },
        { label: 'Where', before: 'Units sold · Norway', after: 'Units sold · Norway' },
        { label: 'When', before: 'Always', after: 'Always' },
        {
          label: 'Source',
          before: unitsSold.source,
          after: 'https://wiki.example/data/definitions/units-sold-october',
        },
        { label: "Don't conclude", before: unitsSold.dontConclude, after: unitsSold.dontConclude },
      ],
      draft: {
        ...unitsSold,
        summary:
          'Units sold in Norway leaves out the 340 accounts our teams use to test the webshop. From 29 May 2026 the test accounts of the new app are left out too. From 1 October 2026 the 28 accounts the returns team uses to test refunds are left out as well.',
        source: 'https://wiki.example/data/definitions/units-sold-october',
      },
    },
  },
  {
    id: 'sug-agent',
    type: 'suggestion',
    domain: 'sales',
    when: 'Yesterday, 16:40',
    title: 'Payment provider delays order data in Poland',
    line: "New context from Claude Code, sent with Kofi Mensah's OK.",
    detail: 'Poland orders arrive up to two days late from the payment provider since 14 October.',
    primary: 'Review',
    secondary: [],
    suggestion: {
      from: 'Kofi Mensah',
      agent: 'Claude Code',
      via: 'a chat',
      on: '21 Oct 2026',
      changes: [
        { label: 'Title', before: '', after: 'Payment provider delays order data in Poland' },
        {
          label: 'What agents should know',
          before: '',
          after:
            'Poland orders arrive up to two days late from the payment provider since 14 October 2026. The last two days of Poland orders are short until the files catch up.',
        },
        { label: 'Kind', before: '', after: kindLabel.issue },
        { label: 'Where', before: '', after: 'Orders · Poland' },
        { label: 'When', before: '', after: 'From 14 Oct 2026, still going on' },
        { label: 'Source', before: '', after: 'https://status.example/payments/poland' },
        {
          label: "Don't conclude",
          before: '',
          after:
            'Low orders in Poland for these days do not mean that customers ordered less. Wait until the data catches up before comparing Poland with other markets.',
        },
      ],
      draft: {
        id: 'draft_poland',
        title: 'Payment provider delays order data in Poland',
        summary:
          'Poland orders arrive up to two days late from the payment provider since 14 October 2026. The last two days of Poland orders are short until the files catch up.',
        domain: 'sales',
        kind: 'issue',
        where: ['Orders', 'Poland'],
        valid: { from: '2026-10-14', ongoing: true },
        when: 'From 14 Oct 2026, still going on',
        status: 'Live',
        checkedBy: 'Jon Abara',
        checkedOn: '22 Oct 2026',
        source: 'https://status.example/payments/poland',
        quote: 'Settlement files for Poland are delayed by up to 48 hours.',
        dontConclude:
          'Low orders in Poland for these days do not mean that customers ordered less. Wait until the data catches up before comparing Poland with other markets.',
      },
    },
  },
  {
    id: 'gap-spain',
    type: 'gap',
    domain: 'sales',
    when: 'This week',
    title: 'Orders in Spain, October 2026',
    line: 'Agents found nothing written down for this, 9 times this week.',
    detail:
      "A draft is ready from what agents asked and a payment provider's status page. Check every part before you publish.",
    primary: 'Review',
    secondary: ['Not something we write down'],
    gap: {
      scope: ['Orders', 'Spain', '1 to 31 Oct 2026'],
      times: 9,
      history: {
        first: '2026-10-06',
        last: '2026-10-23',
        weeks: [
          { week: '2026-10-05', calls: 11 },
          { week: '2026-10-12', calls: null },
          { week: '2026-10-19', calls: 9 },
        ],
        total: 20,
        atLeast: true,
      },
      draft: spainDraft,
    },
  },
  {
    // A gap across a month edge: 3 calls about 30 October and 3 about 1 November. Each month alone
    // stays under 5; counted together over 7 days, the card comes (the agreed change to FR-606 case 1).
    id: 'gap-germany',
    type: 'gap',
    domain: 'sales',
    when: 'This week',
    title: 'Orders in Germany, 30 Oct to 1 Nov 2026',
    line: 'Agents found nothing written down for this, 6 times this week: 3 about 30 October and 3 about 1 November, counted together.',
    detail:
      'Each month alone stayed under 5, so no card came until the two were counted together. Nothing is drafted yet: write what agents should know about orders in Germany across the two months.',
    primary: 'Write context',
    secondary: ['Not something we write down', ASK_SOMEONE],
    gap: {
      scope: ['Orders', 'Germany', '30 Oct to 1 Nov 2026'],
      times: 6,
      // Its first week: the two months were counted together only from this week.
      history: {
        first: '2026-10-20',
        last: '2026-10-22',
        weeks: [{ week: '2026-10-19', calls: 6 }],
        total: 6,
        atLeast: false,
      },
      acrossMonths: 'October and November 2026',
    },
  },
  {
    // Asked about for weeks, then quiet: none this week. Its weeks show when the asking stopped.
    id: 'gap-returns',
    type: 'gap',
    domain: 'sales',
    when: '2 Sep',
    title: 'Returns in United Kingdom, August 2026',
    line: 'Agents found nothing written down for this. Nobody asked about it again this week.',
    detail:
      'Nothing is drafted yet: write what agents should know about Returns in United Kingdom, August 2026.',
    primary: 'Write context',
    secondary: ['Not something we write down', ASK_SOMEONE],
    gap: {
      scope: ['Returns', 'United Kingdom', 'August 2026'],
      times: 0,
      // The week of 5 Oct had fewer than 5, so the total is a floor.
      history: {
        first: '2026-09-02',
        last: '2026-10-08',
        weeks: [
          { week: '2026-08-31', calls: 6 },
          { week: '2026-09-07', calls: 9 },
          { week: '2026-09-14', calls: 7 },
          { week: '2026-09-21', calls: 0 },
          { week: '2026-09-28', calls: 5 },
          { week: '2026-10-05', calls: null },
          { week: '2026-10-12', calls: 0 },
          { week: '2026-10-19', calls: 0 },
        ],
        total: 27,
        atLeast: true,
      },
    },
  },
  {
    id: 'flag-germany',
    type: 'flag',
    domain: 'sales',
    when: 'Yesterday, 11:05',
    title: 'Orders lags by one day in the source tool',
    line: 'Reported unclear: “Is this Germany only, or every market?”',
    detail: 'Agents keep getting the context item until it is changed.',
    primary: 'Open the context item',
    secondary: ['Not a problem'],
    factId: 'itm_0tmqp7o1',
    flag: {
      reason: 'unclear',
      note: 'Is this Germany only, or every market?',
      when: '21 Oct 2026',
      by: 'Maria Lindqvist',
      via: 'Ask',
      question: 'Why are Germany orders low for yesterday?',
      correction:
        "Every market's payment files arrive the morning after, so yesterday's orders are always short. Leave out the last day when you compare weeks.",
      link: 'https://wiki.example/data/freshness',
    },
  },
  {
    id: 'look-sales',
    type: 'look',
    domain: 'sales',
    when: 'Today, 09:41',
    title: '2 saved questions need a look',
    line: 'One after Payment provider switched in Norway was archived, one after a check date passed.',
    detail:
      'Agents get the new answer until someone fixes the item, or keeps the new answer as the saved one. Quality has before and now for each.',
    primary: 'Open in Quality',
    secondary: [],
    look: { questions: ['sq-support-norway', 'sq-gross-margin'] },
  },
  {
    id: 'alert-orders-norway',
    type: 'alert',
    domain: 'sales',
    when: 'Tue 20 Oct',
    title: `Orders in ${creditMarket.name}: conflict, 3 times`,
    line: alertCardWords.disagree.line,
    detail: alertCardWords.disagree.detail,
    primary: alertCardWords.disagree.open,
    secondary: [],
    alert: {
      rule: 'disagree',
      name: 'Conflict',
      href: `/observability?dock=topic.orders-${creditMarket.slug}`,
      pair: 'itm_gift_store_credit.itm_gift_card_only',
    },
  },
  {
    id: 'check-returns',
    type: 'check',
    domain: 'sales',
    when: 'Since 2 Oct',
    title: 'Returns changed definition on 28 April 2026',
    line: 'Its check date passed on 2 Oct. Agents are told it may be out of date.',
    detail: 'Last checked by Jon Abara, 2 Jul 2026.',
    primary: 'Still true',
    secondary: [UPDATE_IT, 'Archive', ASK_SOMEONE],
    factId: 'itm_ra39ow6c',
  },
  {
    id: 'check-margin',
    type: 'check',
    domain: 'sales',
    when: 'Since 7 Oct',
    title: 'What to rule out before explaining a jump in Gross margin',
    due: 'source',
    changed: ['Gross margin'],
    line: `${demoTool(DEMO_DEFINITIONS)} changed the definition of Gross margin on 7 Oct, after this context item was checked.`,
    detail: 'Last checked by Sofia Brandt, 30 Sep 2026.',
    primary: 'Still true',
    secondary: [UPDATE_IT, 'Archive', ASK_SOMEONE],
    factId: 'itm_kcy22j54',
  },
  {
    id: 'sug-jon',
    type: 'suggestion',
    domain: 'marketing',
    when: '20 Oct',
    title: 'Norway launch campaign started on 24 March 2026',
    line: 'A change from Jon Abara, written in the editor.',
    detail: 'Adds that the campaign budget is held until 19 November 2026.',
    primary: 'Review',
    secondary: [],
    factId: campaign.id,
    suggestion: {
      factId: campaign.id,
      from: 'Jon Abara',
      via: 'editor',
      on: '20 Oct 2026',
      note: 'Finance asked about the held budget twice this month.',
      changes: [
        {
          label: 'What agents should know',
          before: campaign.summary,
          after: `${campaign.summary} Its budget is held until 19 November 2026.`,
        },
        { label: 'Kind', before: kindLabel.event, after: kindLabel.event },
        {
          label: 'Where',
          before: 'Return on ad spend · Norway',
          after: 'Return on ad spend · Norway',
        },
        { label: 'When', before: campaign.when, after: campaign.when },
        { label: 'Source', before: campaign.source, after: campaign.source },
        { label: "Don't conclude", before: campaign.dontConclude, after: campaign.dontConclude },
      ],
      draft: {
        ...campaign,
        summary: `${campaign.summary} Its budget is held until 19 November 2026.`,
      },
    },
  },
  {
    id: 'check-italy',
    type: 'check',
    domain: 'marketing',
    when: 'Since 18 Sep',
    title: 'Regulator paused price promotions in Italy on 18 April 2026',
    line: 'Its check date passed on 18 Sep. Agents are told it may be out of date.',
    detail: 'Last checked by Tomas Eriksen, 20 Jun 2026.',
    primary: 'Still true',
    secondary: [UPDATE_IT, 'Archive', ASK_SOMEONE],
    factId: 'itm_pfet8zj3',
  },
]
export const cards: InboxCard[] = allCards.filter((c) => !notSeeded.has(c.id))

/* More suggestions waiting for Jon, one for each state the full-screen review shows. */
const when: Record<string, string> = {
  'sug-ines-format': 'Today, 09:12',
  'sug-ines-link': 'Today, 09:12',
  'sug-ines-order': 'Today, 09:12',
  'sug-ines-long': 'Today, 09:12',
  'sug-ines-dates': 'Today, 09:12',
  'sug-sofia-clash': 'Today, 08:30',
  // Returned with a note yesterday; Lars answered in the comments this morning, so it is back.
  'sug-lars-retire': 'Today, 08:50',
  'drive-marketplace': 'Today, 06:00',
  'drive-bundles': 'Today, 06:00',
}
const extra: InboxCard[] = []
for (const r of reviews.filter((r) => when[r.id])) {
  const fact = r.retire
    ? factById(r.retire.factId)
    : r.mode === 'edit'
      ? facts.find((f) => f.title === r.title)
      : undefined
  extra.push({
    id: r.id,
    type: 'suggestion',
    domain: 'sales',
    when: when[r.id]!,
    title: r.title,
    source: r.synced
      ? {
          tool: r.synced.tool,
          connector: r.synced.connector,
          folder: r.synced.folder,
          doc: r.synced.doc,
          read: r.synced.read,
        }
      : undefined,
    line: r.synced
      ? `New context from ${r.synced.tool}: ${r.synced.doc}.`
      : r.mode === 'retire'
        ? `${r.from} suggests archiving it.`
        : r.mode === 'new'
          ? `New context from ${r.from}.`
          : `A change from ${r.from}, from ${r.via}.`,
    detail: r.summary,
    primary: 'Review',
    secondary: [],
    factId: fact?.id,
    suggestion: {
      factId: fact?.id,
      from: r.from,
      via: r.via,
      on: r.on,
      note: r.note,
      changes: [],
      draft: fact
        ? {
            ...fact,
            summary: r.source.after.split('\n')[0] || fact.summary,
            status: r.mode === 'retire' ? 'Archived' : fact.status,
          }
        : {
            ...facts[0]!,
            id: `draft_${r.id}`,
            title: r.title,
            summary: r.source.after,
            // Where and when come from what the review pulled out: "New: Orders, Germany", "From: 15 Oct 2026".
            where: r.moved.find((m) => m.label === 'New')?.after.split(', ') ?? ['Orders'],
            when: ((w) => (w ? `From ${w}, still going on` : 'Always'))(
              r.moved.find((m) => m.label === 'From')?.after,
            ),
            kind: 'note',
          },
    },
  })
}
// Newest first, as the Inbox says: today's after Ines's first change, yesterday's after the agent's.
cards.splice(
  1,
  0,
  ...extra
    .filter((c) => c.when.startsWith('Today') && !c.source)
    .sort((a, b) => b.when.localeCompare(a.when)),
)
// Suggestions from a sync sit together, under one header per read.
cards.splice(
  cards.findIndex((c) => c.id === 'sug-sofia-clash') + 1,
  0,
  ...extra.filter((c) => c.source),
)
cards.splice(
  cards.findIndex((c) => c.id === 'sug-agent') + 1,
  0,
  ...extra.filter((c) => !c.when.startsWith('Today')),
)

export const waiting: Waiting[] = [
  {
    id: 'wait-jon',
    for: 'Jon Abara',
    title: 'Norway launch campaign started on 24 March 2026',
    waitingFor: 'Tomas Eriksen, owner of Marketing',
    domain: 'marketing',
    sent: '20 Oct',
    card: 'sug-jon',
  },
  {
    id: 'wait-ines',
    for: 'Ines Duarte',
    title: 'Units sold excludes test accounts',
    waitingFor: 'Jon Abara, owner of Sales',
    domain: 'sales',
    sent: 'Today',
    card: 'sug-ines',
  },
]

/**
 * The days a Nothing written yet card's question is about, as the service gives them (end
 * exclusive): what the page a question link opens sets its dates to.
 */
export const questionDays: Record<string, { start: string; end: string }> = {
  'gap-germany': { start: '2026-10-30', end: '2026-11-02' },
  'gap-spain': { start: '2026-10-01', end: '2026-11-01' },
}

/**
 * Question links the demo opens on a fresh load, by the card each asks about: a copied link lives
 * only as long as the page, and these let an address show the page a link opens.
 */
export const demoQuestions: Record<string, string> = {
  'demo-question-orders-in-germany': 'gap-germany',
  'demo-question-returns-check': 'check-returns',
}

/**
 * `?demo=reports`: reports of every kind of sender beside the week's one from Ask, for the Reported
 * pane. Maria's from Ask with only her question, as the service's demo sends it; Claude Code's with
 * its words; an agent the fixed list has no name for, with none; and a person whose name is gone.
 */
export const reportCards: InboxCard[] = [
  {
    id: 'flag-norway',
    type: 'flag',
    domain: 'sales',
    when: '28 Nov',
    title: 'Online sales to Norway stopped on 4 August 2026',
    line: 'Reported wrong: “It should say that parcels already on their way still arrived in the first days.”',
    detail: 'Agents keep getting the context item until it is changed.',
    primary: 'Open the context item',
    secondary: ['Not a problem'],
    factId: 'itm_norway_stop',
    flag: {
      reason: 'wrong',
      note: 'It should say that parcels already on their way still arrived in the first days.',
      when: '28 Nov 2026',
      by: 'Maria Lindqvist',
      via: 'Ask',
      question: 'How did orders in Norway change in October 2026?',
    },
  },
  {
    id: 'flag-agent',
    type: 'flag',
    domain: 'sales',
    when: '27 Nov',
    title: 'Returns changed definition on 28 April 2026',
    line: 'Reported unclear: “Is this the whole month or the days so far?”',
    detail: 'Agents keep getting the context item until it is changed.',
    primary: 'Open the context item',
    secondary: ['Not a problem'],
    factId: 'itm_ra39ow6c',
    flag: {
      reason: 'unclear',
      note: 'Is this the whole month or the days so far?',
      when: '27 Nov 2026',
      by: '',
      via: 'an agent',
      agent: 'Claude Code',
    },
  },
  {
    id: 'flag-agent-quiet',
    type: 'flag',
    domain: 'sales',
    when: '26 Nov',
    title: 'An answer was reported as wrong',
    line: 'Reported wrong.',
    detail: 'Agents keep getting the same answer until its context is changed.',
    primary: 'Not a problem',
    secondary: [],
    flag: { reason: 'wrong', note: '', when: '26 Nov 2026', by: '', via: 'an agent' },
  },
  {
    id: 'flag-unnamed',
    type: 'flag',
    domain: 'sales',
    when: '25 Nov',
    title: 'Units sold excludes test accounts',
    line: 'Reported wrong: “The test accounts were closed in October.”',
    detail: 'Agents keep getting the context item until it is changed.',
    primary: 'Open the context item',
    secondary: ['Not a problem'],
    factId: 'itm_s90n5xps',
    flag: {
      reason: 'wrong',
      note: 'The test accounts were closed in October.',
      when: '25 Nov 2026',
      by: '',
      via: 'Ask',
      question: 'Does Units sold leave out test accounts?',
    },
  },
]

/**
 * When a card came in, from the words the demo gives it, on the demo's day (lib/today.ts): as the
 * service gives every card its time. "This week" is three days back; words with no day are today.
 */
export function atOf(when: string): string {
  const day = Date.parse(`${DEMO_TODAY}T00:00:00Z`)
  const time = /(\d{2}:\d{2})/.exec(when)?.[1] ?? '09:00'
  const at = (ms: number) => `${new Date(ms).toISOString().slice(0, 10)}T${time}:00Z`
  if (/^Yesterday/.test(when)) return at(day - DAY)
  if (/^This week/.test(when)) return at(day - 3 * DAY)
  const date = /(\d{1,2} [A-Z][a-z]{2})(?: (\d{4}))?/.exec(when)
  if (!date) return at(day)
  return at(Date.parse(`${date[1]} ${date[2] ?? DEMO_TODAY.slice(0, 4)} 00:00 UTC`))
}
const DAY = 86_400_000
