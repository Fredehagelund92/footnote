/*
  What the section "What someone said in a Slack thread becomes a note" shows
  (landing/components/Said.astro): a Slack thread, the reply that carries Footnote's mark, and
  beside it the note that reply became, its source the message's link. It is a demonstration the
  page plays, and its caption says so. The thread, the Spain story and Elena Ruiz are invented for
  it and are not in the demo; Alex Moreau and Jon Abara are the demo's people.
  Footnote has no Slack app and never reads Slack: the person copies the message and its link, and
  the steps under the window say so. A source is a link and a sentence copied from it, and the app
  shows only that; the Slack mark beside it is the page's. The mark is Slack's own file, unchanged
  and never animated (landing/components/Sprite.astro), as Slack's brand terms ask. The thread is
  drawn in the page's own look, not Slack's. test/landing.test.ts holds the words to the app's.
*/

export type Message = {
  initials: string
  color: string
  name: string
  time: string
  text: string
  /** Its reactions: an emoji and how many, the reader's own one marked. */
  reactions?: readonly { emoji: string; label: string; count: number; mine?: boolean }[]
  /** The reply the note was made from: it carries the note's mark. */
  noted?: boolean
}

/** #webshop-spain: a question, the answer to it in the thread, and the ask to write it down. */
export const thread = {
  channel: '# webshop-spain',
  kind: 'Thread',
  day: 'Monday 16 November',
  messages: [
    {
      initials: 'AM',
      color: '#4f5bd5',
      name: 'Alex Moreau',
      time: '09:12',
      text: 'Orders in Spain jumped on 14 November. Was that the campaign?',
    },
    {
      initials: 'ER',
      color: '#8a5a2b',
      name: 'Elena Ruiz',
      time: '09:20',
      text: 'No, a price error. Every tent showed 50% off in the Spanish webshop from 08:00 to 14:00 on 14 Nov. We kept the orders.',
      reactions: [
        { emoji: '✅', label: 'check mark', count: 3 },
        { emoji: '👀', label: 'eyes', count: 1, mine: true },
      ],
      noted: true,
    },
    {
      initials: 'AM',
      color: '#4f5bd5',
      name: 'Alex Moreau',
      time: '09:24',
      text: "So it isn't demand. Can someone write it down so the agents stop calling it a campaign?",
    },
  ] satisfies Message[],
}

/** The context item the reply became, checked by the owner of Sales. */
export const note = {
  title: 'A price error put every tent at half price in Spain on 14 November 2026',
  chips: ['Event', 'Orders', 'Spain', '14 Nov 2026'],
  /** The sentence copied from the message, as the editor's Source keeps it. */
  quote:
    'No, a price error. Every tent showed 50% off in the Spanish webshop from 08:00 to 14:00 on 14 Nov.',
  /** The message's link, as Slack's Copy link gives it. The workspace is invented. */
  source: 'https://your-team.slack.com/archives/C08SPAIN/p1763284812',
  back: "Back to Elena's message in Slack",
  writer: { initials: 'AM', color: '#4f5bd5', name: 'Alex Moreau' },
  dont: 'Higher orders in Spain on 14 November do not mean a campaign worked.',
}

/** The owner's check, then the answer an agent and Ask give from the note. */
export const checked = {
  owner: { initials: 'JA', color: '#12746b', name: 'Jon Abara', role: 'owner of Sales' },
  on: '16 Nov 2026',
  where: 'Then in Ask, and in your agent',
  line: 'Checked',
  answer:
    'A price error put every tent at half price in the Spanish webshop for six hours, so orders jumped that day. It was not a campaign.',
}

/** How the words get from Slack to the note today, with no Slack app. */
export const steps = [
  { title: 'Copy the message and its link', text: "Copy link is in the message's menu in Slack." },
  {
    title: 'Paste it into Footnote, or hand it to your agent',
    text: 'It becomes your draft, with the message as its source. Only you see it.',
  },
  {
    title: 'The owner checks it',
    text: 'Then Ask and agents answer from it, and say where it comes from.',
  },
] as const

export const caption =
  'A demonstration the page plays, not a recording. The thread, the company and the people are invented. Footnote has no Slack app: you copy the message and its link, and Footnote never reads Slack.'
