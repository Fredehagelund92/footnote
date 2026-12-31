import { randomUUID } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { agentToolNames } from '../../src/domain/agents.ts'
import { openEdition, people } from './fixtures.ts'
import { signInHarness } from './sign-in-harness.ts'

/*
  Publishing without review (FR-421), end to end on PostgreSQL. It is off for the workspace until an
  admin switches it on; then an owner of a domain lets one app agent publish low-risk new items
  there. A suggestion the policy covers is published in the transaction that sent it, as the
  owner's decision with a link to the policy; anything else waits for review and the reply says
  why. The database refuses a decision under a policy whenever a rule does not hold, whoever
  writes it. An owner of the domain or an admin undoes such a publish later; the person the agent
  works for and the owner turn the policy off.
*/

const harness = await signInHarness()
const { admin, browser, registered, signInFlow, exchange, mcpClient } = harness

/** A reviewed vocabulary version for a term, ready to serve. */
async function reviewedTerm(key: string, name: string, area: string | null) {
  const { rows: made } = await admin.query<{ id: string }>(
    `insert into vocab_term_versions (term_key,version_no,name,area_id,content_digest)
     values ($1,1,$2,$3,sha256(convert_to($1::text,'UTF8'))) returning id::text`,
    [key, name, area],
  )
  const { rows: asked } = await admin.query<{ id: string }>(
    `insert into proposals (subject,action,state,area_id,vocab_version_id,proposer_id,channel)
     values ('vocabulary','create','submitted',$1,$2,$3,'form') returning id::text`,
    [area, made[0]!.id, people.author],
  )
  await admin.query(
    `insert into decisions (proposal_id,vocab_version_id,area_id,decided_by,capacity,outcome,reason)
     values ($1,$2,$3,$4,'administrator','accept','Reviewed vocabulary')`,
    [asked[0]!.id, made[0]!.id, area, people.admin],
  )
  return made[0]!.id
}

// The fixtures' live note about Orders is archived, so a new rule about Orders clashes with
// nothing live unless a test publishes one. Marketing spend, a Marketing metric, and the market
// Norway go live beside it, and the member owns Marketing.
beforeAll(async () => {
  await admin.query(
    "insert into area_assignments (area_id,person_id,role) values ('marketing',$1,'owner')",
    [people.member],
  )
  await admin.query("insert into vocab_terms (key,kind) values ('metric:marketing_spend','metric')")
  const terms = [
    await reviewedTerm('metric:marketing_spend', 'Marketing spend', 'marketing'),
    await reviewedTerm('dim:market', 'Market', null),
    await reviewedTerm('val:market/norway', 'Norway', null),
  ]
  const { rows } = await admin.query<{ item: string; version: string }>(
    `select item_id as item, version_id::text as version from item_version_service
      where editions @> (select seq from live_edition)`,
  )
  const live = rows[0]!
  await admin.query(
    `insert into decisions (item_version_id,area_id,decided_by,capacity,outcome,reason)
     values ($1,'finance',$2,'owner','retire','Archived for these tests')`,
    [live.version, people.owner],
  )
  const seq = await openEdition(admin)
  await admin.query('select edition_close_item($1,$2)', [seq, live.item])
  for (const term of terms)
    await admin.query('select edition_serve_vocab_version($1,$2)', [seq, term])
  await admin.query('select edition_seal($1)', [seq])
  await admin.query('select edition_publish($1)', [seq])
})

type Who = Awaited<ReturnType<typeof signedIn>>
type Reply = {
  status: string
  draft_id: string
  message?: string
  url?: string | null
  policy?: { published: boolean; set_by: string; domain: string; waits_because?: string }
}

async function signedIn(name: string) {
  const person = browser()
  await person.signIn(name)
  return person
}

async function connect(person = 'author') {
  const clientId = await registered()
  const flow = await signInFlow(clientId, { person, scope: 'read feedback propose' })
  const tokens = await exchange(clientId, flow.code!, flow.verifier)
  expect(tokens.status).toBe(200)
  const { rows } = await admin.query<{ id: string }>(
    "select id::text from auth.agents where kind='app' and client_id=$1",
    [clientId],
  )
  return { clientId, token: tokens.body.access_token!, agentId: rows[0]!.id }
}

let n = 0
/** A rule about Orders, in Finance; or another kind, other metrics, or markets. */
function suggestion(
  options: { kind?: string; metrics?: string[]; markets?: string[]; title?: string } = {},
) {
  n += 1
  const title = options.title ?? `Finance closes the books on day ${n} of each month`
  return {
    text: `${title}.`,
    kind: options.kind ?? 'note',
    area: 'finance',
    scope: {
      metrics: options.metrics ?? ['Orders'],
      ...(options.markets
        ? { dimension_filters: [{ dimension: 'Market', values: options.markets }] }
        : {}),
    },
    window: { from: '2026-10-01' },
    evidence: [{ url: `https://wiki.example/finance/close-${n}`, quote: `${title}.` }],
    new_item: true,
  }
}

/** The agent writes a draft and, on the person's yes, sends the revision it showed them. */
async function suggest(token: string, args: Record<string, unknown> = suggestion()) {
  const wire = await mcpClient(token)
  const written = await wire.callTool({ name: 'write_draft', arguments: args })
  expect(written.isError).not.toBe(true)
  const draft = written.structuredContent as { draft_id: string; revision: number }
  const reply = await wire.callTool({
    name: 'send_draft',
    arguments: { draft_id: draft.draft_id, revision: draft.revision },
  })
  await wire.close()
  expect(reply.isError).not.toBe(true)
  return reply.structuredContent as Reply
}

/** Undoes a decision, as the screens do, with a key that makes a retry apply once. */
const undo = (who: Who, decisionId: string) =>
  who.api(
    '/decisions/undo',
    { token: `decision:${decisionId}` },
    { 'idempotency-key': randomUUID() },
  )

const switchTo = (who: Who, on: boolean) =>
  who.api('/agent-policies/switch', { on, reason: on ? 'Trying it in Finance' : 'Stopping it' })

const setPolicy = (who: Who, agentId: string, options: { areaId?: string; perDay?: number } = {}) =>
  who.api('/agent-policies', {
    agentId,
    areaId: options.areaId ?? 'finance',
    perDay: options.perDay ?? 10,
    reason: 'Its month-end rules have been right for weeks',
  })

const proposal = async (id: string) =>
  (
    await admin.query<{ state: string; item_id: string | null }>(
      'select state::text, item_id from proposals where id=$1',
      [id],
    )
  ).rows[0]!

const decisionsOf = async (id: string) =>
  (
    await admin.query<{
      id: string
      decided_by: string
      capacity: string
      auto_policy_id: string | null
      reason: string | null
    }>(
      `select id::text, decided_by::text, capacity::text, auto_policy_id::text, reason from decisions
        where proposal_id=$1 order by decided_at`,
      [id],
    )
  ).rows

const live = async (itemId: string) =>
  (
    await admin.query(
      `select 1 from item_version_service s where s.item_id=$1
          and s.editions @> (select seq from live_edition)`,
      [itemId],
    )
  ).rows.length > 0

let boss: Who
let owner: Who
beforeEach(async () => {
  harness.advance(61)
  await admin.query(
    `insert into settings_versions (key,version,value,reason)
     select 'limits.agent_drafts',max(version)+1,'{"per_day":100,"open":100}','test'
       from settings_versions where key='limits.agent_drafts'`,
  )
  boss = await signedIn('admin')
  owner = await signedIn('owner')
  // Every test starts from the workspace switch off, which ends every policy.
  expect((await switchTo(boss, false)).status).toBe(200)
})

describe('publishing without review', () => {
  it('is off for the workspace until an admin switches it on', async () => {
    const app = await connect('author')
    expect(await (await boss.api('/agent-policies/switch')).json()).toEqual({ on: false, open: 0 })
    const refused = await setPolicy(owner, app.agentId)
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/off for the workspace/)
    // The database refuses one too, whoever writes it.
    await expect(
      admin.query(
        `insert into agent_policies (agent_id,area_id,per_day,set_by,reason)
         values ($1,'finance',5,$2,'test')`,
        [app.agentId, people.owner],
      ),
    ).rejects.toThrow(/off for the workspace/)
    const sent = await suggest(app.token)
    expect(sent.status).toBe('sent')
    expect(sent.policy).toBeUndefined()
    // Only an admin switches it.
    expect((await owner.api('/agent-policies/switch', { on: true, reason: 'x' })).status).toBe(403)
  })

  it("publishes a low-risk new rule at once, as the owner's own decision under the policy", async () => {
    const app = await connect('author')
    expect(await (await switchTo(boss, true)).json()).toEqual({ on: true, ended: 0 })
    const set = await setPolicy(owner, app.agentId, { perDay: 3 })
    expect(set.status).toBe(200)
    const policy = (await set.json()) as { id: string; pause: string | null; canEnd: boolean }
    expect(policy).toMatchObject({
      agentId: app.agentId,
      areaId: 'finance',
      areaName: 'Finance',
      perDay: 3,
      setBy: { id: people.owner, name: 'owner' },
      person: { id: people.author, name: 'author' },
      today: 0,
      pause: null,
      canEnd: true,
    })

    const reply = await suggest(app.token)
    expect(reply).toMatchObject({
      status: 'published',
      policy: { published: true, set_by: 'owner', domain: 'Finance' },
    })
    // In the app's words, which the agent relays to the person: never "policy".
    expect(reply.message).toBe(
      "Published with owner's permission to publish without review in Finance: agents get it now. An owner of Finance can undo it from its history.",
    )
    const p = await proposal(reply.draft_id)
    expect(p.state).toBe('accepted')
    expect(await live(p.item_id!)).toBe(true)
    expect(reply.url).toBe(`http://localhost:5173/context/${p.item_id}`)

    // The decision names the owner who set the policy, with a link to it, in the app's words.
    const [decision] = await decisionsOf(reply.draft_id)
    expect(decision).toMatchObject({
      decided_by: people.owner,
      capacity: 'owner',
      auto_policy_id: policy.id,
      reason:
        "Published with owner's permission for Test client to publish without review in Finance.",
    })
    // The history log names the owner as who decided, with the agent and the policy.
    const { rows: audit } = await admin.query<{ actor: string; details: Record<string, unknown> }>(
      `select actor_id::text as actor, details from audit_log
        where action='decision.accept' and subject_id=$1`,
      [reply.draft_id],
    )
    expect(audit).toMatchObject([
      {
        actor: people.owner,
        details: {
          policy: { id: policy.id, setBy: people.owner, setByName: 'owner' },
          agent: { name: 'Test client', personId: people.author },
        },
      },
    ])
    // The edition that published it names the owner too, and the serving guard passed it.
    const { rows: edition } = await admin.query<{ by: string }>(
      `select e.actor_id::text as by from editions e join live_edition l on l.seq=e.seq`,
    )
    expect(edition[0]?.by).toBe(people.owner)

    // Every agent then reads it as published without review, never as checked, and an answer
    // that rests on it alone is Partial (the agent-side review, finding 3).
    const wire = await mcpClient(app.token)
    const read = await wire.callTool({
      name: 'get_context',
      arguments: { question: 'How did orders do in October 2026?' },
    })
    await wire.close()
    const served = read.structuredContent as {
      status: string
      say: string
      context: Record<string, unknown>[]
    }
    expect(served.status).toBe('partial')
    expect(served.say).toContain('Nobody checked it: it was published without review.')
    expect(served.context).toMatchObject([
      {
        id: p.item_id,
        published_without_review: { permission_of: 'the owner of Finance' },
      },
    ])
    expect(served.context[0]).not.toHaveProperty('checked')

    // Its row in Agents and access shows the policy, with today's count.
    const rows = (await (await boss.api('/agents')).json()) as {
      id: string
      policies: { id: string; today: number }[]
    }[]
    expect(rows.find((r) => r.id === app.agentId)?.policies).toMatchObject([
      { id: policy.id, today: 1 },
    ])
    // The owner who set it undoes it later, as for any publish under a policy.
    expect((await undo(owner, decision!.id)).status).toBe(200)
    expect(await live(p.item_id!)).toBe(false)
  })

  it('publishes only a draft its own agent wrote: one the person started, or another agent wrote, waits', async () => {
    const app = await connect('author')
    const other = await connect('author')
    await switchTo(boss, true)
    expect((await setPolicy(owner, app.agentId)).status).toBe(200)
    const call = async (token: string, name: string, args: Record<string, unknown>) => {
      const wire = await mcpClient(token)
      const reply = await wire.callTool({ name, arguments: args })
      await wire.close()
      return reply.structuredContent as Reply & { revision: number }
    }
    // Another agent of the same person wrote it: the permission is not that agent's.
    const theirs = await call(other.token, 'write_draft', suggestion())
    const sentForThem = await call(app.token, 'send_draft', {
      draft_id: theirs.draft_id,
      revision: theirs.revision,
    })
    expect(sentForThem.status).toBe('sent')
    expect(sentForThem.policy).toBeUndefined()
    expect((await proposal(theirs.draft_id)).state).toBe('submitted')
    // The person started it in Footnote and the agent finished it: it waits for review too.
    const author = await signedIn('author')
    const started = await author.api(
      '/drafts',
      {
        draft: {
          kind: 'note',
          title: 'Finance closes the books on the last day of each month',
          summary: 'Finance closes the books on the last day of each month.',
          scope: { metrics: ['metric:orders'], dimensions: [], dimensionValues: [] },
        },
      },
      { 'idempotency-key': randomUUID() },
    )
    expect(started.status).toBe(200)
    const id = ((await started.json()) as { proposalId: string }).proposalId
    const read = await call(app.token, 'read_draft', { draft_id: id })
    const finished = await call(app.token, 'write_draft', {
      draft_id: id,
      revision: read.revision,
      window: { from: '2026-10-01' },
      evidence: [
        {
          url: 'https://wiki.example/finance/close-last',
          quote: 'Finance closes the books on the last day of each month.',
        },
      ],
    })
    const sent = await call(app.token, 'send_draft', {
      draft_id: id,
      revision: finished.revision,
    })
    expect(sent.status).toBe('sent')
    expect(sent.policy).toBeUndefined()
    expect(await decisionsOf(id)).toEqual([])
  })

  it('keeps every other suggestion waiting for review, and says why', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    expect((await setPolicy(owner, app.agentId)).status).toBe(200)

    // Not low risk: a guide and an event start at normal risk, whatever the policy.
    const guide = await suggest(app.token, suggestion({ kind: 'guide' }))
    expect(guide.policy).toMatchObject({ published: false, waits_because: 'it is not low risk' })
    const event = await suggest(app.token, suggestion({ kind: 'event' }))
    expect(event.policy).toMatchObject({ published: false, waits_because: 'it is not low risk' })
    // A clash with a live item: once one rule about closing the books is live, the next one about
    // closing them clashes with it, and an owner says how they relate.
    const first = await suggest(app.token)
    expect(first.status).toBe('published')
    const clash = await suggest(
      app.token,
      suggestion({ title: 'Finance closes the books two days late in December' }),
    )
    expect(clash.policy).toMatchObject({
      published: false,
      waits_because: 'it clashes with live context',
    })
    for (const id of [guide.draft_id, event.draft_id, clash.draft_id]) {
      expect((await proposal(id)).state).toBe('submitted')
      expect(await decisionsOf(id)).toEqual([])
    }
    const [decision] = await decisionsOf(first.draft_id)
    expect((await undo(owner, decision!.id)).status).toBe(200)
  })

  it("publishes nothing about another domain's metric, whatever domain the agent names", async () => {
    // The call of the agent-side review (finding 4): a permission in Finance, an item about
    // Marketing spend, sent with area finance.
    const app = await connect('author')
    await switchTo(boss, true)
    expect((await setPolicy(owner, app.agentId)).status).toBe(200)
    const other = await suggest(app.token, suggestion({ metrics: ['Marketing spend'] }))
    expect(other.status).toBe('sent')
    expect(other.policy).toBeUndefined()
    expect(other.message).toBe(
      'Sent to the owner of Marketing. It waits for their check, and nothing changes until they publish it.',
    )
    const { rows } = await admin.query<{ area: string }>(
      'select area_id as area from proposals where id=$1',
      [other.draft_id],
    )
    expect(rows[0]!.area).toBe('marketing')
    // Naming a Finance metric beside it lets the agent's domain stand, and the permission holds it back.
    const both = await suggest(
      app.token,
      suggestion({
        metrics: ['Orders', 'Marketing spend'],
        title: 'Spend per order counts gift cards',
      }),
    )
    expect(both.status).toBe('sent')
    expect(both.policy).toMatchObject({
      published: false,
      domain: 'Finance',
      waits_because: "it is about another domain's metric",
    })
    // An item about no metric applies to every domain's questions, so it waits too.
    const none = await suggest(
      app.token,
      suggestion({ metrics: [], markets: ['Norway'], title: 'Norway closes the books a day late' }),
    )
    expect(none.policy).toMatchObject({
      published: false,
      waits_because: 'it names no metric of the domain',
    })
    for (const id of [other.draft_id, both.draft_id, none.draft_id]) {
      expect((await proposal(id)).state).toBe('submitted')
      expect(await decisionsOf(id)).toEqual([])
    }
  })

  it("publishes a draft of the owner's own agent whose check date passed before it was sent", async () => {
    const app = await connect('owner')
    await switchTo(boss, true)
    expect((await setPolicy(owner, app.agentId)).status).toBe(200)
    const wire = await mcpClient(app.token)
    const written = await wire.callTool({ name: 'write_draft', arguments: suggestion() })
    const { draft_id } = written.structuredContent as { draft_id: string }
    // Written long ago: its check date came and went while it was a draft.
    const { rows } = await admin.query<{ revision: number }>(
      `update proposals set draft = draft || '{"reviewDate":"2026-01-02"}' where id=$1 returning revision`,
      [draft_id],
    )
    const sent = await wire.callTool({
      name: 'send_draft',
      arguments: { draft_id, revision: rows[0]!.revision },
    })
    await wire.close()
    const reply = sent.structuredContent as Reply
    expect(reply).toMatchObject({ status: 'published', policy: { published: true } })
    expect(reply.message).toMatch(/Its check date had passed: the next one is \d+ \w+ \d{4}\.$/)
    expect((await proposal(draft_id)).state).toBe('accepted')
    // Taken back, so the rules of the next tests clash with nothing.
    const [decision] = await decisionsOf(draft_id)
    expect((await undo(owner, decision!.id)).status).toBe(200)
  })

  it('stops at the daily cap, counting what was undone', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    await setPolicy(owner, app.agentId, { perDay: 1 })
    const first = await suggest(app.token)
    expect(first.status).toBe('published')
    const [decision] = await decisionsOf(first.draft_id)
    // An owner undoes it later; the suggestion waits for review again and the item goes.
    expect((await undo(owner, decision!.id)).status).toBe(200)
    expect((await proposal(first.draft_id)).state).toBe('submitted')
    expect(await live((await proposal(first.draft_id)).item_id!)).toBe(false)
    const second = await suggest(app.token)
    expect(second.policy).toMatchObject({
      published: false,
      waits_because: 'the permission published its most for today',
    })
  })

  it('lets an owner or an admin undo it later, never the person the agent works for', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    await setPolicy(owner, app.agentId)
    const reply = await suggest(app.token)
    expect(reply.status).toBe('published')
    const [decision] = await decisionsOf(reply.draft_id)
    const author = await signedIn('author')
    expect((await undo(author, decision!.id)).status).toBe(403)
    // The admin did not decide it, and may still undo it.
    expect((await undo(boss, decision!.id)).status).toBe(200)
    expect((await proposal(reply.draft_id)).state).toBe('submitted')
    expect((await undo(owner, decision!.id)).status).toBe(409)
  })

  it('waits for review once the owner who set it is no longer an owner of the domain', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    await setPolicy(owner, app.agentId)
    // Finance gets another owner, then the one who set the policy stops being one.
    await admin.query(
      "insert into area_assignments (area_id,person_id,role) values ('finance',$1,'owner')",
      [people.stranger],
    )
    await admin.query(
      `update area_assignments set valid_at = tstzrange(lower(valid_at), now())
        where area_id='finance' and person_id=$1 and role='owner' and upper_inf(valid_at)`,
      [people.owner],
    )
    try {
      const listed = (await (await boss.api('/areas/finance/agent-policies')).json()) as {
        policies: { pause: string | null }[]
      }
      expect(listed.policies).toMatchObject([{ pause: 'not_owner' }])
      const reply = await suggest(app.token)
      expect(reply.policy).toMatchObject({
        published: false,
        waits_because: 'the person who gave the permission is no longer an owner of the domain',
      })
      expect(await decisionsOf(reply.draft_id)).toEqual([])
    } finally {
      await admin.query(
        `update area_assignments set valid_at = tstzrange(lower(valid_at), now())
          where area_id='finance' and person_id=$1 and role='owner' and upper_inf(valid_at)`,
        [people.stranger],
      )
      await admin.query(
        "insert into area_assignments (area_id,person_id,role) values ('finance',$1,'owner')",
        [people.owner],
      )
    }
  })

  it('is set only by an owner of the domain, never by an admin who is not one, only for an app', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    const author = await signedIn('author')
    // The person the agent works for owns no domain.
    expect((await setPolicy(author, app.agentId)).status).toBe(403)
    // The owner of Finance owns no Marketing.
    expect((await setPolicy(owner, app.agentId, { areaId: 'marketing' })).status).toBe(403)
    // An admin who owns neither domain sets none, and sees no apps to choose from.
    expect((await setPolicy(boss, app.agentId, { areaId: 'marketing' })).status).toBe(403)
    expect((await setPolicy(boss, app.agentId)).status).toBe(403)
    const view = (await (await boss.api('/areas/finance/agent-policies')).json()) as {
      canSet: boolean
      agents: unknown[]
    }
    expect(view).toMatchObject({ canSet: false, agents: [] })
    await expect(
      admin.query(
        `insert into agent_policies (agent_id,area_id,per_day,set_by,reason)
         values ($1,'finance',5,$2,'test')`,
        [app.agentId, people.admin],
      ),
    ).rejects.toThrow(/Only an owner of the domain/)
    const reply = await suggest(app.token)
    expect(reply.status).toBe('sent')
    expect(reply.policy).toBeUndefined()
    // An access key never suggests, so it never has a policy.
    const key = (await (await boss.api('/access-keys', { name: 'Nightly digest' })).json()) as {
      id: string
    }
    const { rows } = await admin.query<{ id: string }>(
      'select id::text from auth.agents where key_id=$1',
      [key.id],
    )
    const refused = await setPolicy(owner, rows[0]!.id)
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/access key/)
    await expect(
      admin.query(
        `insert into agent_policies (agent_id,area_id,per_day,set_by,reason)
         values ($1,'finance',5,$2,'test')`,
        [rows[0]!.id, people.owner],
      ),
    ).rejects.toThrow(/Only an app/)
  })

  it('turns off at once for the person the agent works for, and for the whole workspace', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    const policy = (await (await setPolicy(owner, app.agentId)).json()) as { id: string }
    const stranger = await signedIn('stranger')
    expect(
      (await stranger.api(`/agent-policies/${policy.id}/end`, { reason: 'Not mine' })).status,
    ).toBe(403)
    const author = await signedIn('author')
    const ended = await author.api(`/agent-policies/${policy.id}/end`, {
      reason: 'I want to check what it sends',
    })
    expect(await ended.json()).toEqual({ changed: true })
    expect((await suggest(app.token)).status).toBe('sent')
    // A policy is never changed, only ended; and ended once.
    await expect(
      admin.query('update agent_policies set per_day=50 where id=$1', [policy.id]),
    ).rejects.toThrow(/never changed/)
    await expect(
      admin.query('delete from agent_policies where id=$1', [policy.id]),
    ).rejects.toThrow(/append-only/)

    // The workspace switch off ends every policy, with the history log keeping each.
    await setPolicy(owner, app.agentId)
    expect(await (await switchTo(boss, false)).json()).toEqual({ on: false, ended: 1 })
    expect((await suggest(app.token)).status).toBe('sent')
    const { rows } = await admin.query<{ action: string }>(
      `select action from audit_log where subject_type='agent' and subject_id=$1 order by seq`,
      [app.agentId],
    )
    expect(rows.map((r) => r.action)).toEqual([
      'agent.policy_set',
      'agent.policy_ended',
      'agent.policy_set',
      'agent.policy_ended',
    ])
  })

  it('ends every policy when the setting is switched off on any path', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    await setPolicy(owner, app.agentId)
    // However the setting changes (here, a version written straight in), the database ends every
    // policy the moment it says false.
    await admin.query(
      `insert into settings_versions (key,version,value,changed_by,reason)
       select 'agents.auto_publish', max(version)+1, 'false', $1, 'Pausing it'
         from settings_versions where key='agents.auto_publish'`,
      [people.admin],
    )
    const { rows } = await admin.query<{ open: number }>(
      'select count(*)::int as open from agent_policies where ended_at is null',
    )
    expect(rows[0]!.open).toBe(0)
    expect((await suggest(app.token)).status).toBe('sent')
  })

  it('ends with the last connection of its app, on whatever path it is revoked', async () => {
    const app = await connect('author')
    await switchTo(boss, true)
    await setPolicy(owner, app.agentId)
    // The person disconnects the app from their own connections, not from Agents and access.
    const author = await signedIn('author')
    const mine = (await (await author.api('/connections')).json()) as { id: string }[]
    for (const c of mine)
      expect((await author.api(`/connections/${c.id}/disconnect`, {})).status).toBe(200)
    const { rows } = await admin.query<{ ended: boolean; reason: string | null }>(
      `select ended_at is not null as ended, ended_reason as reason from agent_policies
        where agent_id=$1`,
      [app.agentId],
    )
    expect(rows).toEqual([{ ended: true, reason: 'The agent was revoked.' }])
    const { rows: audit } = await admin.query<{ actor: string }>(
      `select actor_id::text as actor from audit_log
        where action='agent.policy_ended' and subject_id=$1`,
      [app.agentId],
    )
    expect(audit).toEqual([{ actor: people.author }])
  })
})

/*
  S2 of the agent write path: an agent is told at connect where it may publish without review, so it
  can tell the person before their yes. One line for each open permission that waits for nothing,
  after the first 512 characters, with the same tools as any agent.
*/
describe('the instructions an agent gets at connect', () => {
  const line = (perDay: number) =>
    `In Finance, owner lets you publish new low-risk items without review, up to ${perDay} a day: say so before the person says yes.`
  /** What an agent reads when it connects with this token: the instructions and its tools. */
  async function connected(token: string) {
    const wire = await mcpClient(token)
    try {
      const { tools } = await wire.listTools()
      return { instructions: wire.getInstructions() ?? '', tools: tools.map((t) => t.name) }
    } finally {
      await wire.close()
    }
  }
  const all = [...agentToolNames]

  it('names the domain, the owner and the limit of an open permission, and changes nothing else', async () => {
    const plain = await connect('author')
    const app = await connect('author')
    await switchTo(boss, true)
    expect((await setPolicy(owner, app.agentId, { perDay: 4 })).status).toBe(200)
    const none = await connected(plain.token)
    const held = await connected(app.token)
    expect(held.instructions).toContain(`\n${line(4)}\n`)
    expect(held.instructions.split(line(4))).toHaveLength(2)
    expect(held.instructions.replace(`${line(4)}\n`, '')).toBe(none.instructions)
    expect(held.instructions.slice(0, 512)).toBe(none.instructions.slice(0, 512))
    expect(none.instructions).not.toContain('lets you publish new low-risk items without review')
    expect(held.tools.sort()).toEqual([...all].sort())
    expect(none.tools.sort()).toEqual([...all].sort())
  })

  it('names none that is ended or paused', async () => {
    await switchTo(boss, true)
    const none = 'lets you publish new low-risk items without review'
    // Ended by the person the agent works for.
    const ended = await connect('author')
    const policy = (await (await setPolicy(owner, ended.agentId)).json()) as { id: string }
    expect((await connected(ended.token)).instructions).toContain(line(10))
    const author = await signedIn('author')
    expect(
      (await author.api(`/agent-policies/${policy.id}/end`, { reason: 'Checking it first' }))
        .status,
    ).toBe(200)
    expect((await connected(ended.token)).instructions).not.toContain(none)

    // Paused: the owner who set it is no longer an owner of Finance.
    const moved = await connect('author')
    expect((await setPolicy(owner, moved.agentId)).status).toBe(200)
    await admin.query(
      "insert into area_assignments (area_id,person_id,role) values ('finance',$1,'owner')",
      [people.stranger],
    )
    await admin.query(
      `update area_assignments set valid_at = tstzrange(lower(valid_at), now())
        where area_id='finance' and person_id=$1 and role='owner' and upper_inf(valid_at)`,
      [people.owner],
    )
    try {
      const notOwner = await connected(moved.token)
      expect(notOwner.instructions).not.toContain(none)
      expect(notOwner.tools.sort()).toEqual([...all].sort())
    } finally {
      await admin.query(
        `update area_assignments set valid_at = tstzrange(lower(valid_at), now())
          where area_id='finance' and person_id=$1 and role='owner' and upper_inf(valid_at)`,
        [people.stranger],
      )
      await admin.query(
        "insert into area_assignments (area_id,person_id,role) values ('finance',$1,'owner')",
        [people.owner],
      )
    }

    // Paused: send_draft is off for the agent, which then lists the other six. Another person's
    // app, since a new agent of the same person and app keeps an admin's switch.
    const off = await connect('stranger')
    expect((await setPolicy(owner, off.agentId)).status).toBe(200)
    expect(
      (
        await boss.api(`/agents/${off.agentId}/tools`, {
          tool: 'send_draft',
          on: false,
          reason: 'Trying read-only for this agent',
        })
      ).status,
    ).toBe(200)
    const listed = (await (await boss.api('/areas/finance/agent-policies')).json()) as {
      policies: { agentId: string; pause: string | null }[]
    }
    expect(listed.policies.find((p) => p.agentId === off.agentId)?.pause).toBe('tool_off')
    const toolOff = await connected(off.token)
    expect(toolOff.instructions).not.toContain(none)
    expect(toolOff.tools.sort()).toEqual(all.filter((t) => t !== 'send_draft').sort())
  })
})

describe('the database guard on a decision under a policy', () => {
  /** A suggestion waiting for review, and the open policy for its agent, as the guard sees them. */
  async function waiting(kind = 'note') {
    const app = await connect('author')
    await switchTo(boss, true)
    // A policy the owner sets after the suggestion was sent, so it still waits.
    const reply = await suggest(app.token, suggestion({ kind }))
    expect(reply.status).toBe('sent')
    const policy = (await (await setPolicy(owner, app.agentId)).json()) as { id: string }
    const { rows } = await admin.query<{ version: string }>(
      'select item_version_id::text as version from proposals where id=$1',
      [reply.draft_id],
    )
    return { app, policy: policy.id, proposal: reply.draft_id, version: rows[0]!.version }
  }

  /** Records an accept under the policy, as the given person, the way the service would. */
  async function decideAs(who: string, w: Awaited<ReturnType<typeof waiting>>, decidedBy = who) {
    await admin.query('begin')
    try {
      await admin.query("select set_config('cl.person_id',$1,true)", [who])
      await admin.query(
        `insert into decisions (proposal_id,item_version_id,area_id,decided_by,capacity,outcome,reason,auto_policy_id)
         values ($1,$2,'finance',$3,'owner','accept','test',$4)`,
        [w.proposal, w.version, decidedBy, w.policy],
      )
    } finally {
      await admin.query('rollback')
    }
  }

  it('accepts one that keeps every rule', async () => {
    const w = await waiting()
    await expect(decideAs(people.owner, w)).resolves.toBeUndefined()
  })

  it('refuses one that is not by the owner who set it, as themselves', async () => {
    const w = await waiting()
    await expect(decideAs(people.author, w, people.owner)).rejects.toThrow(
      /not by the person who set the policy/,
    )
    await expect(decideAs(people.admin, w)).rejects.toThrow(/not by the person who set the policy/)
  })

  it('refuses one above low risk', async () => {
    const w = await waiting('event')
    await expect(decideAs(people.owner, w)).rejects.toThrow(/only publishes low-risk items/)
  })

  it('refuses one while send_draft is off for the agent', async () => {
    const w = await waiting()
    await admin.query(
      "update auth.agents set tools = array_remove(tools, 'send_draft') where id=$1",
      [w.app.agentId],
    )
    await expect(decideAs(people.owner, w)).rejects.toThrow(/send_draft is off/)
  })

  it('refuses one once the workspace switch is off', async () => {
    const w = await waiting()
    await switchTo(boss, false)
    await expect(decideAs(people.owner, w)).rejects.toThrow(/the policy is off/)
  })
})
