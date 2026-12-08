import { OpenAPIHandler } from '@orpc/openapi/fetch'
import { implement, ORPCError } from '@orpc/server'
import { describe, expect, it } from 'vitest'
import { check, readmeQuestion } from '../../src/cli/check.ts'
import { run } from '../../src/cli/commands.ts'
import type { LoopTurn } from '../../src/contract/answer.ts'
import { API_PREFIX, contract } from '../../src/contract/index.ts'
import loopAnswers from '../../src/web/api/mock/data/loop-answers.json' with { type: 'json' }

/*
  `footnote check` against a stand-in service: the contract's own handler for the three calls the
  check makes (how people sign in, sign-in, Ask's lookup) and a doorway at /mcp, so what goes over
  the wire is what the service sends. Each step passes, and each fails on its own with the step
  named and a non-zero exit. tests/image/quick-start.sh runs it on the images, and compose.yaml's
  ready service on every docker compose up.
*/

const customs =
  'Online sales to Norway stopped on 4 August 2026: A new customs rule stopped all online sales to Norway from 4 August 2026, so orders there fell to almost nothing.[1]'
const launch =
  'Norway launch campaign started on 21 September 2025: We started the Norway launch campaign on 21 September 2025.[2]'
const checked = {
  ...(loopAnswers[readmeQuestion as keyof typeof loopAnswers] as unknown as LoopTurn),
  state: 'grounded',
  text: `What is written for Orders and Norway.\n\n${customs}\n\n${launch}`,
  conflict: [],
} satisfies LoopTurn

type Stand = {
  methods?: { method: 'dev' | 'demo' | 'oidc'; demo: boolean }
  signIn?: () => never
  turn?: Partial<LoopTurn> | null
  lookup?: () => never
  mcp?: () => Response
  /** What answers in front of the service, as a login or another site would. */
  front?: () => Response
  slow?: boolean
}

const csrf = 'csrf-7f3a-secret'
const cookie = 'footnote_session=s3ss10n-secret'
const bypass = 'bypass-0b5e-secret'

function standIn(stand: Stand = {}) {
  const os = implement(contract)
  const router = {
    auth: {
      methods: os.auth.methods.handler(async () => {
        if (stand.slow) await new Promise((resolve) => setTimeout(resolve, 1_000))
        return {
          name: null,
          start: null,
          profileLabel: null,
          drivers: false,
          first: false,
          ...(stand.methods ?? { method: 'demo', demo: true }),
        }
      }),
      signIn: os.auth.signIn.handler(({ input }) => {
        stand.signIn?.()
        if (input.email !== 'per_ravi@example.test')
          throw new ORPCError('NOT_FOUND', { message: 'No such person' })
        return {
          person: {
            id: 'per_ravi',
            name: 'Ravi Kapoor',
            initials: 'RK',
            permissions: { roles: ['administrator'], assignments: [] },
          },
          csrfToken: csrf,
          profileLabel: null,
          modelConnected: false,
        }
      }),
    },
    ask: {
      lookup: os.ask.lookup.handler(async function* () {
        await Promise.resolve(stand.lookup?.())
        yield { type: 'progress', working: 'Looking up Orders and Norway' }
        if (stand.turn !== null) yield { type: 'turn', turn: { ...checked, ...stand.turn } }
      }),
    },
  }
  const handler = new OpenAPIHandler(router)
  const calls: Request[] = []
  const fetch = async (input: Request | string | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    calls.push(request.clone())
    const url = new URL(request.url)
    const front = stand.front?.()
    if (front) {
      // Only a fetch that follows redirects would read on; the check must not.
      expect(request.redirect).toBe('manual')
      return front
    }
    if (url.pathname === '/mcp')
      return (
        stand.mcp?.() ??
        new Response('{"error":"Bearer token required"}', {
          status: 401,
          headers: {
            'www-authenticate': `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp", scope="context:read"`,
          },
        })
      )
    // As a real fetch does, the call ends when its signal does.
    const aborted = new Promise<never>((_, reject) =>
      request.signal.addEventListener('abort', () => reject(request.signal.reason as Error)),
    )
    const { matched, response } = await Promise.race([
      handler.handle(request, { prefix: API_PREFIX }),
      aborted,
    ])
    if (!matched) return new Response('Not found', { status: 404 })
    if (url.pathname.endsWith('/auth/sign-in')) response.headers.append('set-cookie', cookie)
    return response
  }
  return { fetch, calls }
}

async function footnote(args: string[], stand: Stand = {}, env: Record<string, string> = {}) {
  const service = standIn(stand)
  let out = ''
  let err = ''
  const code = await run(['check', ...args], {
    stdout: (text) => (out += text),
    stderr: (text) => (err += text),
    env,
    fetch: service.fetch,
  })
  for (const secret of [csrf, cookie, bypass, 's3ss10n']) {
    expect(out).not.toContain(secret)
    expect(err).not.toContain(secret)
  }
  return { code, out, err, calls: service.calls }
}

const web = 'http://localhost:8080'

describe('footnote check', () => {
  it('says ready only after the question is answered Checked and the doorway asks for sign-in', async () => {
    const { code, out, calls } = await footnote([web, '--mcp', 'http://localhost:3000/mcp'])
    expect(code).toBe(0)
    const lines = out.trimEnd().split('\n')
    expect(lines).toHaveLength(5)
    expect(lines[0]).toMatch(/^ok {4}Service {3}http:\/\/localhost:8080 answers: the demo/)
    expect(lines[1]).toMatch(/^ok {4}Sign-in {3}signed in as Ravi Kapoor \(\d+\.\d s\)$/)
    expect(lines[2]).toContain(`asked "${readmeQuestion}": Checked, the customs rule first`)
    expect(lines[3]).toMatch(
      /^ok {4}Agents {4}http:\/\/localhost:3000\/mcp asks an agent to sign in/,
    )
    expect(lines[4]).toBe('Footnote is ready: open http://localhost:8080')
    // Changes come from the address people open, as a browser's do.
    const posts = calls.filter((call) => call.method === 'POST' && !call.url.endsWith('/mcp'))
    expect(posts.map((call) => call.headers.get('origin'))).toEqual([web, web])
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
      '/api/v1/auth/methods',
      '/api/v1/auth/sign-in',
      '/api/v1/ask/lookup',
      '/mcp',
    ])
  })

  it('reaches the doorway at one address and holds it to the one agents are given', async () => {
    // As compose's ready service does: inside the service's network, for the ports a person sees.
    const inside = [
      'http://web:8080',
      '--origin',
      'http://localhost:8081',
      '--mcp',
      'http://localhost:3000/mcp',
    ]
    const moved = await footnote([...inside, '--agents', 'http://localhost:3001/mcp'], {
      mcp: () =>
        new Response(null, {
          status: 401,
          headers: {
            'www-authenticate':
              'Bearer resource_metadata="http://localhost:3001/.well-known/oauth-protected-resource/mcp"',
          },
        }),
    })
    expect(moved.code).toBe(0)
    expect(moved.out).toContain('Footnote is ready: open http://localhost:8081\n')
    const wrong = await footnote([...inside, '--agents', 'http://localhost:3001/mcp'])
    expect(wrong.code).toBe(1)
    expect(wrong.out).toContain(
      'fail  Agents    http://localhost:3000/mcp sends agents to http://localhost:3000, not http://localhost:3001',
    )
  })

  it('takes 127.0.0.1 and localhost as the same computer, never another host', async () => {
    const same = await footnote(['http://127.0.0.1:3000'], {}, { FOOTNOTE_ORIGIN: web })
    expect(same.code).toBe(0)
    const other = await footnote([web, '--agents', 'http://example.test:8080/mcp'])
    expect(other.code).toBe(1)
    expect(other.out).toContain(
      'sends agents to http://localhost:8080, not http://example.test:8080',
    )
  })

  describe('names the step that failed, and stops there', () => {
    it('Service: nothing answers', async () => {
      const service = standIn()
      let out = ''
      const code = await run(['check', web], {
        stdout: (text) => (out += text),
        stderr: () => {},
        env: {},
        fetch: () => Promise.reject(new TypeError('fetch failed')),
      })
      expect(code).toBe(1)
      expect(out).toMatch(/^fail {2}Service {3}nothing answers at http:\/\/localhost:8080 \(/)
      expect(out).toContain('Footnote is not ready: the Service step failed.')
      expect(service.calls).toEqual([])
    })

    it('Service: a login in front of it, or something that is not the service', async () => {
      const login = await footnote(['https://footnote-demo.example'], {
        front: () =>
          new Response(null, {
            status: 302,
            headers: {
              location: 'https://vercel.com/sso-api?url=https%3A%2F%2Ffootnote-demo.example',
            },
          }),
      })
      expect(login.code).toBe(1)
      expect(login.out).toContain(
        'fail  Service   https://footnote-demo.example sends the check on to https://vercel.com: Vercel Authentication. Set VERCEL_AUTOMATION_BYPASS_SECRET to its bypass secret',
      )
      const elsewhere = await footnote([web], {
        front: () => new Response(null, { status: 301, headers: { location: '/login' } }),
      })
      expect(elsewhere.out).toContain(
        'http://localhost:8080 sends the check on to http://localhost:8080, not to the service',
      )
      const page = await footnote([web], {
        front: () => Response.json({ hello: 'a page, not the service' }),
      })
      expect(page.code).toBe(1)
      expect(page.out).toContain(
        'fail  Service   http://localhost:8080 answers, but not as the service does at /api/v1',
      )
    })

    it('Service: an install that is not the demo has no answer to the question', async () => {
      const { code, out, calls } = await footnote([web], {
        methods: { method: 'dev', demo: false },
      })
      expect(code).toBe(1)
      expect(out).toContain(
        "fail  Service   http://localhost:8080 answers, but this install is not the demo: the README's question has no answer here",
      )
      expect(calls).toHaveLength(1)
      const company = await footnote([web], { methods: { method: 'oidc', demo: false } })
      expect(company.out).toContain("people sign in with the company's provider")
    })

    it('Service: no answer within the time a step has', async () => {
      const service = standIn({ slow: true })
      const result = await check({
        url: web,
        origin: web,
        mcp: `${web}/mcp`,
        agents: `${web}/mcp`,
        ifDemo: false,
        fetch: service.fetch,
        timeoutMs: 50,
      })
      expect(result.ready).toBe(false)
      expect(result.steps).toEqual([
        expect.objectContaining({
          step: 'service',
          ok: false,
          said: 'http://localhost:8080 did not answer within 0.05 s',
        }),
      ])
    })

    it('Sign-in: the service takes no changes from that address', async () => {
      const { code, out } = await footnote([web], {
        signIn: () => {
          throw new ORPCError('FORBIDDEN', { message: "We can't take changes from this address." })
        },
      })
      expect(code).toBe(1)
      expect(out).toContain(
        "fail  Sign-in   the service refused: We can't take changes from this address. (FORBIDDEN). It takes changes from its web app's address: is http://localhost:8080 that address (--origin)?",
      )
      expect(out).toContain('Footnote is not ready: the Sign-in step failed.')
      expect(out).not.toContain('Question')
    })

    it('Sign-in: Ravi Kapoor is not in the picker', async () => {
      const { code, out } = await footnote([web], {
        signIn: () => {
          throw new ORPCError('NOT_FOUND', { message: 'No such person' })
        },
      })
      expect(code).toBe(1)
      expect(out).toContain(
        'fail  Sign-in   the service refused: No such person (NOT_FOUND). Is Ravi Kapoor in its people picker?',
      )
    })

    it('Question: answered, but not Checked', async () => {
      const { code, out } = await footnote([web], { turn: { state: 'conflict' } })
      expect(code).toBe(1)
      expect(out).toContain(
        `fail  Question  asked "${readmeQuestion}": the answer is Conflict, not Checked`,
      )
      expect(out).toContain('Footnote is not ready: the Question step failed.')
      expect(out).not.toContain('Agents')
    })

    it("Question: a real model's own words, citing the customs rule first", async () => {
      // What a real model wrote on footnote dev --live: its words, not the item's.
      const item = (n: number, title: string) => ({
        id: `item-${n}`,
        title,
        kind: 'event',
        domain: null,
        about: [],
        status: 'live' as const,
        checked: null,
        outOfDate: null,
        n,
      })
      const turn = {
        text: 'Nothing written gives a figure for orders in Norway in October 2026, but the written record says online sales to Norway stopped on 4 August 2026.[1]\n\nThe Norway launch campaign started in 2025.[2]',
        items: [
          item(2, 'Norway launch campaign started on 21 September 2025'),
          item(1, 'Online sales to Norway stopped on 4 August 2026'),
        ],
      }
      const { code, out } = await footnote([web], { turn })
      expect(out).toContain('Checked, the customs rule first')
      expect(code).toBe(0)
      const other = await footnote([web], {
        turn: { ...turn, items: [item(1, 'Norway launch campaign started on 21 September 2025')] },
      })
      expect(other.code).toBe(1)
      expect(other.out).toContain('Checked, but the customs rule is not first.')
    })

    it('Question: Checked, but something else first', async () => {
      const { code, out } = await footnote([web], {
        turn: { text: `What is written for Orders and Norway.\n\n${launch}\n\n${customs}` },
      })
      expect(code).toBe(1)
      expect(out).toContain(
        'Checked, but the customs rule is not first. First: "Norway launch campaign started on 21 September 2025',
      )
    })

    it('Question: Ask asks back, or ends with no answer, or refuses', async () => {
      const back = await footnote([web], { turn: { kind: 'question', state: null } })
      expect(back.out).toContain('Ask answered with a question')
      const none = await footnote([web], { turn: null })
      expect(none.out).toContain('the answer ended with no turn')
      // With real models, a key the provider refuses stops Ask: the check says so, as Ask does.
      const key = await footnote([web], {
        turn: {
          kind: 'stopped',
          state: null,
          stopped: 'key',
          text: "The model provider refused Ask's key, so nothing is shown. An administrator needs to give Footnote a key that works.",
        },
      })
      expect(key.code).toBe(1)
      expect(key.out).toContain(
        `asked "${readmeQuestion}": The model provider refused Ask's key, so nothing is shown. (`,
      )
      const refused = await footnote([web], {
        lookup: () => {
          throw new ORPCError('PRECONDITION_FAILED', {
            message: "Agents don't get any context yet. Ask an admin to finish the setup.",
          })
        },
      })
      expect(refused.out).toContain(
        "fail  Question  the service refused: Agents don't get any context yet. Ask an admin to finish the setup. (PRECONDITION_FAILED)",
      )
      for (const run of [back, none, refused]) expect(run.code).toBe(1)
    })

    it('Agents: the doorway lets anyone in, or does not say where to sign in', async () => {
      const open = await footnote([web], { mcp: () => new Response('{}', { status: 200 }) })
      expect(open.code).toBe(1)
      expect(open.out).toContain(
        'fail  Agents    http://localhost:8080/mcp answered 200, not 401 (sign in)',
      )
      expect(open.out).toContain('Footnote is not ready: the Agents step failed.')
      const silent = await footnote([web], { mcp: () => new Response(null, { status: 401 }) })
      expect(silent.code).toBe(1)
      expect(silent.out).toContain(
        'http://localhost:8080/mcp asks for sign-in, but does not say where',
      )
    })
  })

  it('checks an install that is not the demo without the question when told to', async () => {
    const { code, out, calls } = await footnote([web, '--if-demo'], {
      methods: { method: 'dev', demo: false },
    })
    expect(code).toBe(0)
    expect(out).toContain(
      'http://localhost:8080 answers: this install is not the demo, so no question is asked',
    )
    expect(out).toContain(
      'Footnote answers at http://localhost:8080. No question was asked, so it is not checked.',
    )
    expect(out).not.toContain('ready')
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
      '/api/v1/auth/methods',
      '/mcp',
    ])
  })

  it("sends Vercel's bypass secret on every request, and never prints it", async () => {
    const { code, out, calls } = await footnote(
      ['https://footnote-demo.example', '--json'],
      {},
      { VERCEL_AUTOMATION_BYPASS_SECRET: bypass },
    )
    expect(code).toBe(0)
    expect(calls.map((call) => call.headers.get('x-vercel-protection-bypass'))).toEqual([
      bypass,
      bypass,
      bypass,
      bypass,
    ])
    expect(JSON.parse(out)).toMatchObject({
      ready: true,
      open: 'https://footnote-demo.example',
      steps: [{ step: 'service' }, { step: 'sign-in' }, { step: 'question' }, { step: 'agents' }],
    })
  })

  it('refuses more than one address, and an address that is not one', async () => {
    expect((await footnote([web, 'http://localhost:8081'])).code).toBe(2)
    expect((await footnote(['not a url'])).code).toBe(2)
    expect((await footnote([web, '--mcp', 'nowhere'])).code).toBe(2)
  })
})
