/*
  The bold controls the docs name (docs/help/README.md, "The docs check"): each with the page that
  names it, the screen it is on, and the way it is drawn there. Plain data, so the docs test (Vitest)
  and the browser check (docs-controls.spec.ts) read the same table. A new bold control in a page
  needs a row here before the docs test passes.
*/

/** How the control is drawn on its screen: a button, a link, a menu item, a list option, or the words of a row. */
export type Drawn = 'button' | 'link' | 'menuitem' | 'option' | 'text'

export type DocControl = {
  /** The bold words, as the page writes them. */
  phrase: string
  /** The page that names it, in docs/help. */
  page: string
  /** The app address it is on. */
  at: string
  drawn: Drawn
  /** A button to press first, by its name, when the control is in what it opens. */
  open?: string
  /** A choice to make first, by its name, when the control is drawn for one choice only. */
  choose?: string
  /** Drawn only once an admin has turned writing help on, which the check does first. */
  writingHelp?: boolean
}

export const docControls: DocControl[] = [
  // The button carries its count after its words: "Go through 20".
  { phrase: 'Go through', page: 'review-a-suggestion', at: '/inbox', drawn: 'text' },
  { phrase: 'Settings', page: 'connect-an-agent', at: '/inbox', drawn: 'link' },
  { phrase: 'Agents and access', page: 'connect-an-agent', at: '/settings/general', drawn: 'link' },
  {
    phrase: 'Copy prompt',
    page: 'connect-an-agent',
    at: '/settings/agents',
    drawn: 'button',
    choose: 'Claude Code',
  },
  {
    phrase: 'Add to Cursor',
    page: 'connect-an-agent',
    at: '/settings/agents',
    drawn: 'link',
    choose: 'Cursor',
  },
  { phrase: 'Disconnect', page: 'connect-an-agent', at: '/settings/agents', drawn: 'button' },
  { phrase: 'Ask', page: 'ask-a-question', at: '/inbox', drawn: 'link' },
  { phrase: 'Read as', page: 'ask-a-question', at: '/ask?example=grounded', drawn: 'text' },
  // The working line carries its count after its words: "What Ask read · 2".
  { phrase: 'What Ask read', page: 'ask-a-question', at: '/ask?example=grounded', drawn: 'text' },
  { phrase: 'Change', page: 'ask-a-question', at: '/ask?example=grounded', drawn: 'button' },
  { phrase: 'New chat', page: 'ask-a-question', at: '/ask', drawn: 'button' },
  { phrase: 'History', page: 'privacy', at: '/ask', drawn: 'button' },
  {
    phrase: 'Still true',
    page: 'keep-context-up-to-date',
    at: '/inbox?card=check-returns',
    drawn: 'button',
  },
  {
    phrase: 'Update it',
    page: 'keep-context-up-to-date',
    at: '/inbox?card=check-returns',
    drawn: 'button',
  },
  {
    phrase: 'More',
    page: 'keep-context-up-to-date',
    at: '/inbox?card=check-returns',
    drawn: 'button',
  },
  {
    phrase: 'More',
    page: 'when-nothing-is-written-yet',
    at: '/inbox?card=gap-germany',
    drawn: 'button',
  },
  {
    phrase: 'Archive',
    page: 'keep-context-up-to-date',
    at: '/inbox?card=check-returns',
    drawn: 'menuitem',
    open: 'More',
  },
  {
    phrase: 'Ask someone who knows',
    page: 'keep-context-up-to-date',
    at: '/inbox?card=check-returns',
    drawn: 'menuitem',
    open: 'More',
  },
  {
    phrase: 'Ask someone who knows',
    page: 'when-nothing-is-written-yet',
    at: '/inbox?card=gap-germany',
    drawn: 'menuitem',
    open: 'More',
  },
  {
    phrase: 'Not a problem',
    page: 'keep-context-up-to-date',
    at: '/inbox?card=flag-germany',
    drawn: 'button',
  },
  {
    phrase: 'Write context',
    page: 'when-nothing-is-written-yet',
    at: '/inbox?card=gap-germany',
    drawn: 'button',
  },
  {
    phrase: 'Not something we write down',
    page: 'when-nothing-is-written-yet',
    at: '/inbox?card=gap-germany',
    drawn: 'button',
  },
  { phrase: 'Observability', page: 'see-what-agents-asked', at: '/inbox', drawn: 'link' },
  {
    phrase: 'Save this view',
    page: 'see-what-agents-asked',
    at: '/observability',
    drawn: 'button',
  },
  {
    phrase: 'Add a question',
    page: 'see-what-agents-asked',
    at: '/observability/quality',
    drawn: 'button',
  },
  {
    phrase: 'Run now',
    page: 'see-what-agents-asked',
    at: '/observability/quality',
    drawn: 'button',
  },
  { phrase: 'Settings', page: 'publish-without-review', at: '/inbox', drawn: 'link' },
  {
    phrase: 'Agents and access',
    page: 'publish-without-review',
    at: '/settings/general',
    drawn: 'link',
  },
  {
    phrase: 'Let owners choose agents that publish without review',
    page: 'publish-without-review',
    at: '/settings/agents',
    drawn: 'text',
    open: 'Show or hide Publish without review',
  },
  {
    phrase: 'Domains and owners',
    page: 'publish-without-review',
    at: '/settings/general',
    drawn: 'link',
  },
  {
    phrase: 'Let an agent publish without review',
    page: 'publish-without-review',
    at: '/settings/domains/sales?autopublish=on',
    drawn: 'button',
  },
  {
    phrase: 'Let it publish',
    page: 'publish-without-review',
    at: '/settings/domains/sales?autopublish=on',
    drawn: 'button',
    open: 'Let an agent publish without review',
  },
  ...[
    'Publish your names',
    'Ask about a number you know',
    'Write what you know, and ask again',
    'Ask your own agent',
  ].map((phrase): DocControl => ({
    phrase,
    page: 'set-up-your-workspace',
    at: '/inbox?demo=setup',
    drawn: 'text',
  })),
  {
    phrase: 'Domain',
    page: 'set-up-your-workspace',
    at: '/inbox?demo=setup&card=names:waiting',
    drawn: 'text',
  },
  {
    phrase: 'Publish all',
    page: 'set-up-your-workspace',
    at: '/inbox?demo=names',
    drawn: 'button',
  },
  {
    phrase: 'Look at these first',
    page: 'set-up-your-workspace',
    at: '/inbox?demo=names&card=names:waiting&show=names',
    drawn: 'text',
  },
  {
    phrase: 'Publish these as suggested',
    page: 'set-up-your-workspace',
    at: '/inbox?demo=names',
    drawn: 'button',
  },
  { phrase: 'Left out', page: 'set-up-your-workspace', at: '/inbox?demo=names', drawn: 'text' },
  { phrase: 'Settings', page: 'domains-and-owners', at: '/inbox', drawn: 'link' },
  {
    phrase: 'Domains and owners',
    page: 'domains-and-owners',
    at: '/settings/general',
    drawn: 'link',
  },
  { phrase: 'Add a domain', page: 'domains-and-owners', at: '/settings/domains', drawn: 'text' },
  {
    phrase: 'Add the domain',
    page: 'domains-and-owners',
    at: '/settings/domains/new',
    drawn: 'button',
  },
  { phrase: 'Invite people', page: 'domains-and-owners', at: '/settings/people', drawn: 'button' },
  { phrase: 'Filter', page: 'context', at: '/context', drawn: 'button' },
  { phrase: 'Filter', page: 'inbox', at: '/inbox', drawn: 'button' },
  { phrase: 'Display', page: 'inbox', at: '/inbox', drawn: 'button' },
  // Display's choices are in what it opens.
  { phrase: 'Group by', page: 'inbox', at: '/inbox', open: 'Display', drawn: 'text' },
  { phrase: 'Order', page: 'inbox', at: '/inbox', open: 'Display', drawn: 'text' },
  { phrase: 'Rows', page: 'inbox', at: '/inbox', open: 'Display', drawn: 'text' },
  { phrase: 'Each row says', page: 'inbox', at: '/inbox', open: 'Display', drawn: 'text' },
  // Clear all shows once two chips are on.
  {
    phrase: 'Clear all',
    page: 'context',
    at: '/context?metric=Orders&d.market=norway',
    drawn: 'button',
  },
  { phrase: 'Context', page: 'write-context', at: '/inbox', drawn: 'link' },
  { phrase: 'Context', page: 'review-a-suggestion', at: '/inbox', drawn: 'link' },
  { phrase: 'Context', page: 'write-with-your-agent', at: '/inbox', drawn: 'link' },
  { phrase: 'Write context', page: 'write-with-your-agent', at: '/context', drawn: 'button' },
  { phrase: 'Write context', page: 'write-context', at: '/context', drawn: 'button' },
  { phrase: 'Settings', page: 'general', at: '/inbox', drawn: 'link' },
  { phrase: 'General', page: 'general', at: '/settings/agents', drawn: 'link' },
  { phrase: 'Save as draft', page: 'write-context', at: '/context/new', drawn: 'button' },
  { phrase: 'Try it', page: 'write-context', at: '/context/new', drawn: 'button' },
  // Before agents read it, in the side panel an edit with overlaps opens by itself.
  {
    phrase: 'Before agents read it',
    page: 'write-context',
    at: '/context/itm_norway_stop/edit',
    drawn: 'text',
  },
  {
    phrase: 'Show what agents get',
    page: 'write-context',
    at: '/context/new',
    drawn: 'menuitem',
    open: 'More',
  },
  // Try it beside a draft for a topic with nothing written: its two answers and its question box.
  {
    phrase: 'Agents get today',
    page: 'write-context',
    at: '/context/new?gap=gap-spain&dock=try.editor',
    drawn: 'text',
  },
  {
    phrase: 'After you publish',
    page: 'write-context',
    at: '/context/new?gap=gap-spain&dock=try.editor',
    drawn: 'text',
  },
  {
    phrase: 'Ask',
    page: 'write-context',
    at: '/context/new?gap=gap-spain&dock=try.editor',
    drawn: 'button',
  },
  { phrase: 'Advanced', page: 'write-with-your-agent', at: '/settings/agents', drawn: 'link' },
  { phrase: 'Settings', page: 'write-with-your-agent', at: '/inbox', drawn: 'link' },
  { phrase: 'Settings', page: 'writing-help', at: '/inbox', drawn: 'link' },
  { phrase: 'Advanced', page: 'writing-help', at: '/settings/agents', drawn: 'link' },
  { phrase: 'Context', page: 'writing-help', at: '/inbox', drawn: 'link' },
  { phrase: 'Write context', page: 'writing-help', at: '/context', drawn: 'button' },
  { phrase: 'Writing help', page: 'writing-help', at: '/context/new', drawn: 'button' },
  { phrase: 'Try it', page: 'writing-help', at: '/context/new', drawn: 'button' },
  // An install with no AI model, which the mock plays from ?model=none.
  {
    phrase: 'Draft from text',
    page: 'writing-help',
    at: '/context/new?model=none',
    drawn: 'button',
  },
  {
    phrase: 'Event',
    page: 'context',
    at: '/context/new?draft=norway',
    drawn: 'option',
    open: 'Kind',
  },
  {
    phrase: 'Warning',
    page: 'context',
    at: '/context/new?draft=norway',
    drawn: 'option',
    open: 'Kind',
  },
  {
    phrase: 'Rule',
    page: 'context',
    at: '/context/new?draft=norway',
    drawn: 'option',
    open: 'Kind',
  },
  {
    phrase: 'Guide',
    page: 'context',
    at: '/context/new?draft=norway',
    drawn: 'option',
    open: 'Kind',
  },
  {
    phrase: 'Write a first version for me',
    page: 'general',
    at: '/settings/general?demo=setup',
    drawn: 'button',
  },
  {
    phrase: 'Keep it',
    page: 'general',
    at: '/settings/general?demo=setup',
    drawn: 'button',
    open: 'Write a first version for me',
  },
  {
    phrase: 'Discard',
    page: 'general',
    at: '/settings/general?demo=setup',
    drawn: 'button',
    open: 'Write a first version for me',
  },
  {
    phrase: 'Start from the guide',
    page: 'general',
    at: '/settings/general?demo=setup',
    drawn: 'button',
  },
  { phrase: 'Settings', page: 'integrations', at: '/inbox', drawn: 'link' },
  { phrase: 'Integrations', page: 'integrations', at: '/settings/general', drawn: 'link' },
  { phrase: 'Connect', page: 'integrations', at: '/settings/integrations', drawn: 'link' },
  {
    phrase: 'Test connection',
    page: 'integrations',
    at: '/settings/integrations/git-markdown/connect?step=2',
    drawn: 'button',
  },
  {
    phrase: 'Change settings',
    page: 'integrations',
    at: '/settings/integrations/cube',
    drawn: 'button',
  },
  {
    phrase: 'Choose views',
    page: 'integrations',
    at: '/settings/integrations/cube',
    drawn: 'button',
  },
  {
    phrase: 'Disconnect',
    page: 'integrations',
    at: '/settings/integrations/cube',
    drawn: 'button',
  },
  {
    phrase: 'Turn off',
    page: 'integrations',
    at: '/settings/integrations/cube',
    drawn: 'button',
  },
  { phrase: 'Conflict', page: 'decide-a-conflict', at: '/context?show=conflicts', drawn: 'text' },
  {
    phrase: 'Keep this one',
    page: 'decide-a-conflict',
    at: '/context/conflicts/itm_gift_card_only.itm_gift_store_credit',
    drawn: 'button',
  },
  {
    phrase: 'Edit this one',
    page: 'decide-a-conflict',
    at: '/context/conflicts/itm_gift_card_only.itm_gift_store_credit',
    drawn: 'button',
  },
  {
    phrase: 'Keep both',
    page: 'decide-a-conflict',
    at: '/context/conflicts/itm_gift_card_only.itm_gift_store_credit',
    drawn: 'button',
  },
  {
    phrase: 'Not a conflict',
    page: 'decide-a-conflict',
    at: '/context/conflicts/itm_gift_card_only.itm_gift_store_credit',
    drawn: 'button',
  },
  {
    phrase: 'Ask the owner',
    page: 'decide-a-conflict',
    at: '/context/conflicts/itm_gift_card_only.itm_gift_store_credit',
    drawn: 'button',
  },
  { phrase: 'Definitions', page: 'definitions', at: '/inbox', drawn: 'link' },
  { phrase: 'New term', page: 'synonyms', at: '/definitions', drawn: 'button' },
  {
    phrase: 'Also called',
    page: 'definitions',
    at: '/definitions/Gross%20sales',
    drawn: 'text',
  },
  {
    phrase: 'Also called',
    page: 'synonyms',
    at: '/definitions/Gross%20sales',
    drawn: 'text',
  },
  {
    phrase: 'Add a name',
    page: 'synonyms',
    at: '/definitions/Gross%20sales',
    drawn: 'button',
  },
  {
    phrase: 'Edit',
    page: 'definitions',
    at: '/definitions/Season',
    drawn: 'button',
  },
  { phrase: 'What moves it', page: 'definitions', at: '/definitions/Orders', drawn: 'text' },
  {
    phrase: 'Part of how it is calculated',
    page: 'definitions',
    at: '/definitions/Orders',
    drawn: 'text',
    open: 'Add what moves Orders',
  },
  {
    phrase: 'Save as draft',
    page: 'definitions',
    at: '/definitions/Orders',
    drawn: 'button',
    open: 'Add what moves Orders',
  },
  {
    phrase: 'Try it with a question',
    page: 'definitions',
    at: '/definitions?dock=def.Net%20revenue',
    drawn: 'button',
  },
  {
    phrase: 'Change the words',
    page: 'definitions',
    at: '/definitions/Revenue?demo=families',
    drawn: 'button',
  },
  {
    phrase: 'Change the words',
    page: 'metric-variants',
    at: '/definitions/Revenue?demo=families',
    drawn: 'button',
  },
  {
    phrase: 'Variants',
    page: 'definitions',
    at: '/definitions/Revenue?demo=families',
    drawn: 'button',
  },
  {
    phrase: 'How it is built',
    page: 'definitions',
    at: '/definitions/Revenue?demo=families',
    drawn: 'button',
  },
  {
    phrase: 'Where it comes from',
    page: 'definitions',
    at: '/definitions/Gross%20sales',
    drawn: 'button',
  },
  {
    phrase: 'History',
    page: 'definitions',
    at: '/definitions/Gross%20sales',
    drawn: 'button',
  },
  {
    phrase: 'Other name for',
    page: 'synonyms',
    at: '/definitions/Webshop/edit',
    drawn: 'text',
  },
  {
    phrase: 'Add value',
    page: 'definitions',
    at: '/definitions/Market',
    drawn: 'button',
  },
  {
    phrase: 'Paste a list',
    page: 'definitions',
    at: '/definitions/Market',
    drawn: 'button',
  },
]
