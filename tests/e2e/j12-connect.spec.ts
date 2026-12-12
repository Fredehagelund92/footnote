import { agentToolNames } from '../../src/domain/agents.ts'
import { agentSignsIn, expect, go, onMockOnly, signInAs, test, unfold } from './go.ts'

// J12, connect an agent: choose the agent, copy the prompt, the page waits and checks every 3
// seconds, the agent signs in and joins Connected agents; past 2 minutes it shows what usually
// helps, at 10 it stops and Keep waiting resumes. One switch per agent: Claude's app and ChatGPT
// take the address, a coding agent the prompt. Someone with no agent of their own meets the
// Connect your AI line on Ask and Definitions, which copies what their agent needs. On the service
// the agent really signs in (agentSignsIn), and each state of the live line happens.

test('copy the prompt, wait, and the agent joins the list', async ({ page }) => {
  await page.clock.install()
  await go(page, '/settings/agents')
  const live = page.getByRole('status').filter({ hasText: /connected|connect…/i })
  // Before a wait begins the line counts the agents the list under it holds, so the two agree.
  await expect(live).toContainText('4 agents are connected')
  await expect(page.getByText('4 agents people have connected.')).toBeVisible()
  await page.getByRole('radio', { name: 'Claude Code', exact: true }).click()
  await page.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(live).toContainText('Waiting for your agent to connect…')
  await agentSignsIn(page)
  await page.clock.runFor(9_000)
  await expect(live).toContainText('Connected: Claude Code, Jon Abara')
  await onMockOnly('pretend agent', () => expect(live).toContainText('A pretend agent signed in.'))
  const list = page.getByRole('list', { name: 'Connected agents' })
  await expect(list.getByRole('listitem').first()).toContainText('Claude CodeNew')
  await expect(page.getByText('5 agents people have connected.')).toBeVisible()
})

test('past 2 minutes it shows what helps; at 10 it stops, and Keep waiting resumes', async ({
  page,
}) => {
  await page.clock.install()
  await go(page, '/settings/agents?connect=waiting')
  const live = page.getByRole('status').filter({ hasText: /waiting|checking/i })
  // Settings is a lazy route that can arrive after the load event: the wait starts once it is on
  // screen, so the clock moves from there.
  await expect(live).toContainText('Waiting for your agent to connect…')
  await page.clock.runFor(120_000)
  await expect(live).toContainText('Still waiting. Nothing has signed in yet.')
  await page.clock.runFor(480_000)
  await expect(live).toContainText('Stopped waiting after 10 minutes.')
  await page.getByRole('button', { name: 'Keep waiting' }).click()
  await expect(live).toContainText('Waiting for your agent to connect…')
})

test('each state has an address', async ({ page }) => {
  // On the service a wait runs out in ten minutes of the page's own time.
  await page.clock.install()
  for (const [flag, text] of [
    ['idle', '4 agents are connected'],
    ['connected', 'It can call get_context'],
    ['declined', 'The connection was declined in the browser.'],
    // Last: on the service, ten minutes of the page's own time pass.
    ['timeout', 'Stopped waiting after 10 minutes.'],
  ] as const) {
    await go(page, `/settings/agents?connect=${flag}`)
    await expect(page.getByText(text)).toBeVisible()
  }
})

test('one switch per agent: the apps take the address, a coding agent the prompt', async ({
  page,
}) => {
  await go(page, '/settings/agents')
  const agents = page.getByRole('radiogroup', { name: 'Your AI' })
  for (const name of ['Claude', 'Claude Code', 'Cursor', 'ChatGPT', 'Other agents'])
    await expect(agents.getByRole('radio', { name, exact: true })).toBeVisible()
  // Claude's app first: a custom connector, its steps and what the browser asks.
  await expect(agents.getByRole('radio', { name: 'Claude', exact: true })).toBeChecked()
  await expect(
    page.getByText('In Claude, open Customize, then Connectors.', { exact: false }),
  ).toBeVisible()
  await expect(
    page.getByText('asks whether to let Claude use your workspace as you', { exact: false }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy prompt' })).toHaveCount(0)
  await agents.getByRole('radio', { name: 'ChatGPT', exact: true }).click()
  await expect(
    page.getByText('In ChatGPT on the web, open Plugins.', { exact: false }),
  ).toBeVisible()
  await expect(
    page.getByText("OpenAI's help doesn't say whether Plus or Free can add one."),
  ).toBeVisible()
  await agents.getByRole('radio', { name: 'Cursor', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy prompt' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Add to Cursor' })).toHaveAttribute(
    'href',
    /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?name=/,
  )
  // The arrow keys move the choice, as in any group of choices.
  await page.keyboard.press('ArrowRight')
  await expect(agents.getByRole('radio', { name: 'ChatGPT', exact: true })).toBeChecked()
  await page.keyboard.press('ArrowRight')
  await expect(agents.getByRole('radio', { name: 'Other agents', exact: true })).toBeChecked()
  await unfold(page, 'Prefer to do it by hand')
  await page.getByRole('button', { name: /VS Code/ }).click()
  await expect(page.getByRole('link', { name: 'Install in VS Code' })).toHaveAttribute(
    'href',
    /^vscode:mcp\/install\?/,
  )
})

test('the dialog shows the same body, and a connect there reaches Settings', async ({ page }) => {
  await page.clock.install()
  await go(page, '/inbox?open=connect')
  const dialog = page.getByRole('dialog', { name: 'Connect an agent' })
  await dialog.getByRole('radio', { name: 'Claude Code', exact: true }).click()
  await dialog.getByRole('button', { name: 'Copy prompt' }).click()
  await agentSignsIn(page)
  await page.clock.runFor(9_000)
  await expect(dialog.getByText('Connected: Claude Code, Jon Abara')).toBeVisible()
  await onMockOnly('pretend agent', () =>
    expect(dialog.getByText('A pretend agent signed in.')).toBeVisible(),
  )
  await dialog.getByRole('button', { name: 'Done' }).click()
  await go(page, '/settings/agents')
  await expect(
    page.getByRole('list', { name: 'Connected agents' }).getByRole('listitem').first(),
  ).toContainText('Claude CodeNew')
})

test('someone with no agent connects one from the Connect your AI line on Ask', async ({
  page,
}) => {
  await page.clock.install()
  // Jon has an agent of his own: no line for him.
  await go(page, '/ask')
  await expect(
    page.getByRole('heading', { name: 'What do you want to know about your metrics?' }),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: 'Connect your AI' })).toHaveCount(0)
  await signInAs(page, 'Tomas Eriksen')
  await go(page, '/definitions')
  await expect(page.getByRole('region', { name: 'Connect your AI' })).toContainText(
    "Connect your AI to your team's checked context.",
  )
  await go(page, '/ask')
  const bar = page.getByRole('region', { name: 'Connect your AI' })
  // Claude's app takes the address; Claude Code the prompt.
  await expect(bar.getByRole('button', { name: 'Copy address' })).toBeVisible()
  await bar.getByRole('button', { name: 'Your AI: Claude' }).click()
  await page.getByRole('menuitemradio', { name: 'Claude Code' }).click()
  await bar.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(bar).toContainText('Waiting for your agent to connect…')
  await agentSignsIn(page)
  await page.clock.runFor(9_000)
  await expect(bar).toContainText('Connected: Claude Code, Tomas Eriksen')
  await onMockOnly('pretend agent', () => expect(bar).toContainText('A pretend agent signed in.'))
  // Connected, the line is gone from the next page.
  await go(page, '/definitions')
  await expect(page.getByPlaceholder('Search definitions')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Connect your AI' })).toHaveCount(0)
})

test('the line opens every step, on the agent chosen there', async ({ page }) => {
  await signInAs(page, 'Tomas Eriksen')
  await go(page, '/ask')
  const bar = page.getByRole('region', { name: 'Connect your AI' })
  await bar.getByRole('button', { name: 'Your AI: Claude' }).click()
  await page.getByRole('menuitemradio', { name: 'ChatGPT' }).click()
  await bar.getByRole('button', { name: 'Your AI: ChatGPT' }).click()
  await page.getByRole('menuitem', { name: 'See every step' }).click()
  const dialog = page.getByRole('dialog', { name: 'Connect an agent' })
  await expect(dialog.getByRole('radio', { name: 'ChatGPT', exact: true })).toBeChecked()
  await expect(
    dialog.getByText('In ChatGPT on the web, open Plugins.', { exact: false }),
  ).toBeVisible()
})

test('the line keeps one height whichever agent is chosen', async ({ page }) => {
  await signInAs(page, 'Tomas Eriksen')
  await go(page, '/ask')
  const bar = page.getByRole('region', { name: 'Connect your AI' })
  // A desktop, a width where the buttons wrap under the words, and a phone.
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const heights = new Set<number>()
    for (const name of ['Claude', 'Claude Code', 'Cursor', 'ChatGPT', 'Other agents']) {
      await bar.getByRole('button', { name: /^Your AI: / }).click()
      await page.getByRole('menuitemradio', { name, exact: true }).click()
      await expect(bar.getByRole('button', { name: `Your AI: ${name}` })).toBeVisible()
      heights.add((await bar.boundingBox())!.height)
    }
    expect([...heights], `at ${width} px`).toHaveLength(1)
  }
})

test('an admin makes a named access key, shown once, lists it, and revokes it', async ({
  page,
}) => {
  await go(page, '/settings/agents')
  await unfold(page, 'Tools and access keys')
  await expect(
    page.getByText("For a bot or a scheduled job that can't sign in. None yet."),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Create an access key' }).click()
  const naming = page.getByRole('dialog', { name: 'Create an access key' })
  // A key needs a name: it is what the list, the history log and a review call it.
  await naming.getByRole('button', { name: 'Create' }).click()
  await expect(naming.getByText('Give it a name, such as what the job does.')).toBeVisible()
  await naming.getByLabel('Name').fill('Weekly sales digest')
  await naming.getByRole('button', { name: 'Create' }).click()
  const shown = page.getByRole('dialog', { name: 'Your new access key' })
  await expect(shown.getByText('Copy it now: it is shown once.')).toBeVisible()
  await shown.getByRole('button', { name: 'Done' }).click()
  await expect(
    page.getByText(
      "For a bot or a scheduled job that can't sign in. 1 key, in Connected agents above.",
    ),
  ).toBeVisible()
  const key = page
    .getByRole('list', { name: 'Connected agents' })
    .getByRole('listitem')
    .filter({ hasText: 'Weekly sales digest' })
  await expect(key).toHaveCount(1)
  await expect(key).toContainText('Weekly sales digestNewAll 4 tools')
  await expect(key).toContainText('Access key, made by Jon Abara')
  await expect(key).toContainText(/never used/i)
  await key.getByRole('button', { name: 'Delete' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete the access key “Weekly sales digest”?' })
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Access key Weekly sales digest deleted')).toBeVisible()
  await expect(key).toHaveCount(0)
  await expect(
    page.getByText("For a bot or a scheduled job that can't sign in. None yet."),
  ).toBeVisible()
})

test('an admin switches one tool off for one agent', async ({ page }) => {
  await go(page, '/settings/agents')
  const kofi = page
    .getByRole('list', { name: 'Connected agents' })
    .getByRole('listitem')
    .filter({ hasText: 'Kofi Mensah' })
  await expect(kofi.first()).toContainText('Claude CodeAll 7 tools')
  await kofi.getByRole('button', { name: 'Details of Claude Code for Kofi Mensah' }).click()
  const tools = page.getByRole('list', { name: 'Tools Claude Code may call' })
  for (const tool of agentToolNames)
    await expect(tools.getByRole('switch', { name: tool })).toBeChecked()
  await expect(kofi.first()).toContainText('Payment provider delays order data in Poland')
  await tools.getByRole('switch', { name: 'send_draft' }).click()
  await expect(page.getByText('send_draft off for Claude Code')).toBeVisible()
  await expect(tools.getByRole('switch', { name: 'send_draft' })).not.toBeChecked()
  await expect(kofi.first()).toContainText('Claude Code6 of 7 tools')
  await expect(kofi.first()).toContainText('Changed by Jon Abara')
})

test('a tool off for every agent is off for each agent, and counted off', async ({ page }) => {
  await go(page, '/settings/agents')
  const kofi = page
    .getByRole('list', { name: 'Connected agents' })
    .getByRole('listitem')
    .filter({ hasText: 'Kofi Mensah' })
  await expect(kofi.first()).toContainText('Claude CodeAll 7 tools')
  await unfold(page, 'Tools and access keys')
  const everyAgent = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Tools and access keys' }) })
    .getByRole('switch', { name: 'write_draft' })
  await everyAgent.click()
  await expect(everyAgent).not.toBeChecked()
  await expect(kofi.first()).toContainText('Claude Code6 of 7 tools')
  await kofi.getByRole('button', { name: 'Details of Claude Code for Kofi Mensah' }).click()
  const tools = page.getByRole('list', { name: 'Tools Claude Code may call' })
  const own = tools.getByRole('switch', { name: 'write_draft' })
  await expect(own).not.toBeChecked()
  await expect(own).toBeDisabled()
  const row = page
    .getByRole('list', { name: 'Drafts' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('switch', { name: 'write_draft' }) })
  await expect(row).toContainText('Off for every agent, in Tools and access keys.')
  await expect(row).toContainText(/Off$/)
  await expect(page.getByText('6 of 7 on', { exact: true })).toBeVisible()
  await everyAgent.click()
  await expect(own).toBeChecked()
  await expect(own).toBeEnabled()
  await expect(row).toContainText(/On$/)
  await expect(page.getByText('7 of 7 on', { exact: true })).toBeVisible()
  await expect(kofi.first()).toContainText('Claude CodeAll 7 tools')
})

test("an agent's tools are grouped, each says On or Off, and Send a draft says it sends", async ({
  page,
}) => {
  await go(page, '/settings/agents')
  await page.getByRole('button', { name: 'Details of Claude Code for Kofi Mensah' }).click()
  const tools = page.getByRole('list', { name: 'Tools Claude Code may call' })
  await expect(tools.getByRole('heading')).toHaveText(['Read context', 'Tell the owner', 'Drafts'])
  await expect(page.getByRole('list', { name: 'Drafts' }).getByRole('switch')).toHaveCount(3)
  const send = tools.getByRole('switch', { name: 'send_draft' })
  const sendRow = page
    .getByRole('list', { name: 'Drafts' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('switch', { name: 'send_draft' }) })
  await expect(sendRow).toContainText("Sends for Kofi: the draft goes to an owner's Inbox.")
  await expect(sendRow).toContainText(/On$/)
  await expect(page.getByText('7 of 7 on', { exact: true })).toBeVisible()
  await send.click()
  await expect(send).not.toBeChecked()
  await expect(sendRow).toContainText(/Off$/)
  await expect(sendRow).toContainText("Send a draft of the person's own to the owner")
  await expect(sendRow).not.toContainText('Sends for Kofi')
  await expect(page.getByText('6 of 7 on', { exact: true })).toBeVisible()
})

test("a tool the person didn't allow can't be switched on", async ({ page }) => {
  await go(page, '/settings/agents')
  const cursor = page
    .getByRole('list', { name: 'Connected agents' })
    .getByRole('listitem')
    .filter({ hasText: 'Cursor' })
  await expect(cursor.first()).toContainText('CursorAll 4 tools')
  await cursor.getByRole('button', { name: 'Details of Cursor for Jon Abara' }).click()
  const tools = page.getByRole('list', { name: 'Tools Cursor may call' })
  await expect(tools.getByRole('switch', { name: 'send_draft' })).toBeDisabled()
  await expect(tools).toContainText("Jon didn't allow this when connecting it.")
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test("each of an agent's tool switches has a 44 px tap area of its own", async ({ page }) => {
    await go(page, '/settings/agents')
    await page.getByRole('button', { name: 'Details of Claude Code for Kofi Mensah' }).click()
    const tools = page.getByRole('list', { name: 'Tools Claude Code may call' })
    await expect(tools.getByRole('switch')).toHaveCount(agentToolNames.length)
    const areas = await tools.evaluate((list) =>
      [...list.querySelectorAll<HTMLElement>('[role=switch]')].map((el) => {
        // The tap area is the switch's ::after, set around its padding box by negative insets.
        const area = getComputedStyle(el, '::after')
        const border = parseFloat(getComputedStyle(el).borderTopWidth)
        const box = el.getBoundingClientRect()
        const height = box.height - 2 * border - parseFloat(area.top) - parseFloat(area.bottom)
        const width = box.width - 2 * border - parseFloat(area.left) - parseFloat(area.right)
        return { top: box.top + box.height / 2 - height / 2, height, width }
      }),
    )
    for (const area of areas) {
      expect(area.height).toBeGreaterThanOrEqual(43.9)
      expect(area.width).toBeGreaterThanOrEqual(43.9)
    }
    // One under the other, no two overlap.
    for (const [above, below] of areas.slice(0, -1).map((a, i) => [a, areas[i + 1]!] as const))
      expect(below.top).toBeGreaterThanOrEqual(above.top + above.height - 0.5)
  })
})
