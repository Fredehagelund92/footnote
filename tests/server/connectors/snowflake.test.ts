import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { builtInConnectors } from '../../../src/connectors/index.ts'
import {
  keyProblem,
  qualifiedUser,
  signedToken,
  signingKey,
  TOKEN_SECONDS,
} from '../../../src/connectors/snowflake/key-pair.ts'
import {
  mapDefinitions,
  nameOf,
  normalSql,
  type ViewDocument,
} from '../../../src/connectors/snowflake/mapping.ts'
import { identifierValue } from '../../../src/connectors/snowflake/sql-api.ts'
import {
  accountOfAddress,
  readViewStatement,
} from '../../../src/connectors/snowflake/unverified.ts'
import {
  registerConnectors,
  type StoredSource,
} from '../../../src/server/modules/connectors/index.ts'
import { SourceReadError } from '../../../src/server/modules/connectors/types.ts'
import { goodViews } from './snowflake-fixture.ts'
import {
  ACCOUNT,
  DATABASE,
  inventedKey,
  SCHEMA,
  snowflakeHost,
  USER,
  type SnowflakeHost,
} from './snowflake-server.ts'

/*
  Snowflake's connector beyond the conformance kit (conformance.test.ts): the key-pair token as
  Snowflake's docs define it, how names and calculations read, what the mapping leaves out, and
  the live route against a fake SQL API on this machine, through the core as the definitions
  pipeline runs it: where the token goes, what is sent, a statement answered later, a result in
  partitions, and each refusal.
*/

const connector = registerConnectors(
  builtInConnectors.filter((module) => module.manifest.id === 'snowflake'),
  [],
)[0]!

let account: SnowflakeHost
const source = (
  config: Record<string, unknown> = {},
  privateKey = account.privateKey,
): StoredSource => ({
  id: 'snowflake',
  name: 'Snowflake',
  config: {
    location: 'account',
    address: account.address,
    user: USER.toLowerCase(),
    database: DATABASE,
    schema: SCHEMA.toLowerCase(),
    account: ACCOUNT,
    ...config,
  },
  secrets: { privateKey },
})
const read = (config: Record<string, unknown> = {}, cursor: string | null = null) =>
  connector.source(source(config)).read({ cursor })
const failure = async (work: Promise<unknown>) => {
  try {
    await work
  } catch (error) {
    if (error instanceof SourceReadError) return error
    throw error
  }
  throw new Error('It did not fail')
}

beforeAll(async () => {
  account = await snowflakeHost()
  for (const view of goodViews()) account.setView(view.name, view.yaml)
})
beforeEach(() => {
  account.requests.length = 0
  account.answerLater(false)
  account.partitionRows(0)
  account.requireWarehouse(false)
  account.padPartitions(0)
})
afterAll(() => account.close())

describe('the key-pair token', () => {
  it('names the public key by the fingerprint OpenSSL gives, as DESCRIBE USER shows it', async () => {
    const key = inventedKey()
    const signing = await signingKey(key.privateKey)
    if (typeof signing === 'string') throw new Error(signing)
    expect(signing.fingerprint).toBe(key.fingerprint)
  })

  it('is signed with the key, issued by the account and user in capitals, for under an hour', async () => {
    const key = inventedKey()
    const signing = await signingKey(key.privateKey)
    if (typeof signing === 'string') throw new Error(signing)
    const now = new Date('2026-12-11T10:00:00Z')
    const token = await signedToken(signing, {
      account: 'myorg-myaccount',
      user: 'footnote_svc',
      now,
    })
    const [header, claims, signature] = token.split('.')
    const decode = (part: string) =>
      JSON.parse(Buffer.from(part, 'base64url').toString()) as unknown
    expect(decode(header!)).toEqual({ alg: 'RS256', typ: 'JWT' })
    expect(decode(claims!)).toEqual({
      iss: `MYORG-MYACCOUNT.FOOTNOTE_SVC.${key.fingerprint}`,
      sub: 'MYORG-MYACCOUNT.FOOTNOTE_SVC',
      iat: now.getTime() / 1000,
      exp: now.getTime() / 1000 + TOKEN_SECONDS,
    })
    expect(TOKEN_SECONDS).toBeLessThan(3600)
    const publicKey = createPublicKey({ key: key.publicKey, format: 'der', type: 'spki' })
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${claims}`),
        publicKey,
        Buffer.from(signature!, 'base64url'),
      ),
    ).toBe(true)
  })

  it('writes a dot of an account as a hyphen, as Snowflake asks', () => {
    expect(qualifiedUser('xy12345.us-east-1', 'Jane.Doe@example.com')).toBe(
      'XY12345-US-EAST-1.JANE.DOE@EXAMPLE.COM',
    )
    expect(accountOfAddress('myorg-myaccount.snowflakecomputing.com')).toBe('MYORG-MYACCOUNT')
    expect(accountOfAddress('xy12345.us-east-1.snowflakecomputing.com')).toBe('XY12345')
    expect(accountOfAddress('myorg-myaccount.privatelink.snowflakecomputing.com')).toBe(
      'MYORG-MYACCOUNT',
    )
  })

  it('refuses a key it cannot sign with, and says why', async () => {
    const encrypted = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
        cipher: 'aes-256-cbc',
        passphrase: 'invented',
      },
    }).privateKey
    const pkcs1 = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    }).privateKey
    const ec = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    }).privateKey
    expect(keyProblem(encrypted)).toBe('encrypted')
    expect(keyProblem(pkcs1)).toBe('pkcs1')
    expect(await signingKey(ec)).toBe('not_a_key')
    expect(await signingKey('{ "type": "service_account" }')).toBe('not_a_key')
  })
})

describe('names and calculations', () => {
  it('reads an unquoted name in lower case, and a quoted one as written', () => {
    expect(nameOf('TOTAL_REVENUE')).toBe('total_revenue')
    expect(nameOf('total_revenue')).toBe('total_revenue')
    expect(nameOf('Total_Revenue')).toBe('total_revenue')
    expect(nameOf('"returnReason"')).toBe('returnReason')
    expect(nameOf('"ORDERS"')).toBe('orders')
    expect(nameOf('"say ""hi"""')).toBe('say "hi"')
    expect(nameOf('')).toBeNull()
  })

  it('reads a calculation the same in any layout and case, but keeps its literals', () => {
    expect(normalSql('SUM( orders.amount )  *  (1 - x)')).toBe(
      normalSql('sum(ORDERS.AMOUNT)*(1-X)'),
    )
    expect(normalSql("status = 'closed'")).not.toBe(normalSql("status = 'CLOSED'"))
    expect(normalSql('"Mixed" + 1')).not.toBe(normalSql('"MIXED" + 1'))
  })

  it('keeps a view name inside its string literal, backslashes and quotes too', () => {
    expect(readViewStatement(`"DB"."S"."it's\\"`)).toBe(
      `SELECT SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('"DB"."S"."it''s\\\\"')`,
    )
  })

  it('names a role or warehouse as Snowflake stores it', () => {
    expect(identifierValue('footnote_reader')).toBe('FOOTNOTE_READER')
    expect(identifierValue('"Mixed Case"')).toBe('Mixed Case')
  })
})

/** One view document, as the worker parses it. */
const view = (document: Record<string, unknown>): ViewDocument => ({ document, file: null })

describe('the mapping', () => {
  it('reads past keys it does not know, and never refuses a newer view for them', async () => {
    const read = await mapDefinitions([
      view({
        name: 'V',
        brand_new_key: { anything: [1, 2] },
        tables: [
          {
            name: 'T',
            another_new_key: true,
            metrics: [{ name: 'M', expr: 'COUNT(*)', some_future_field: 'x' }],
          },
        ],
      }),
    ])
    expect(read.complete).toBe(true)
    expect(read.definitions.map((definition) => definition.ref)).toEqual(['snowflake:v.t/m'])
  })

  it('leaves out a private dimension, which Snowflake accepts though its docs do not', async () => {
    const read = await mapDefinitions([
      view({
        name: 'V',
        tables: [
          {
            name: 'T',
            dimensions: [
              { name: 'SHOWN', expr: 'a', description: 'Shown.' },
              {
                name: 'HIDDEN',
                expr: 'b',
                description: 'Hidden.',
                access_modifier: 'private_access',
              },
            ],
          },
        ],
      }),
    ])
    expect(read.definitions.map((definition) => definition.baseName)).toEqual(['shown'])
  })

  it('sends a view’s own members on an imported table, and follows its imports for their meaning', async () => {
    const importing = (total: string) =>
      view({
        name: 'ORDERS_BY_CUSTOMER',
        imports: [{ database_name: 'DB', schema_name: 'S', name: 'SALES' }],
        tables: [
          {
            name: 'ORDERS',
            is_imported: true,
            metrics: [
              {
                name: 'M_DOUBLE_TOTAL',
                expr: 'orders.m_total * 2',
                access_modifier: 'public_access',
              },
            ],
          },
        ],
        imported_semantic_models: [
          {
            name: 'SALES',
            tables: [{ name: 'ORDERS', metrics: [{ name: 'M_TOTAL', expr: total }] }],
          },
        ],
      })
    const read = await mapDefinitions([importing('SUM(amount)')])
    expect(read.definitions.map((definition) => definition.ref)).toEqual([
      'snowflake:orders_by_customer.orders/m_double_total',
    ])
    expect(read.warnings).toContainEqual({
      type: 'warning',
      code: 'snowflake.imports_views',
      target: 'orders_by_customer',
    })
    // A change to the imported metric moves the one built on it.
    const changed = await mapDefinitions([importing('SUM(amount - discount)')])
    expect(changed.definitions[0]!.changeMark).not.toBe(read.definitions[0]!.changeMark)
  })

  it('keeps one of two views of one name, whatever their order', async () => {
    const a = view({
      name: 'V',
      tables: [{ name: 'T', metrics: [{ name: 'A', expr: 'COUNT(*)' }] }],
    })
    const b: ViewDocument = {
      document: { name: 'v', tables: [{ name: 'T', metrics: [{ name: 'B', expr: 'COUNT(*)' }] }] },
      file: 'b.yaml',
    }
    const one = await mapDefinitions([a, b])
    const other = await mapDefinitions([b, a])
    expect(one.definitions).toEqual(other.definitions)
    expect(one.warnings).toContainEqual({
      type: 'warning',
      code: 'snowflake.same_name',
      target: 'v',
    })
  })

  it('leaves out a derived metric built on a metric the view lacks, and reads in part', async () => {
    const read = await mapDefinitions([
      view({
        name: 'V',
        tables: [{ name: 'T', metrics: [{ name: 'A', expr: 'COUNT(*)' }] }],
        metrics: [{ name: 'RATIO', expr: 't.a / t.missing' }],
      }),
    ])
    expect(read.complete).toBe(false)
    expect(read.definitions.map((definition) => definition.baseName)).toEqual(['a'])
    expect(read.warnings).toContainEqual({
      type: 'warning',
      code: 'snowflake.unresolved_metric',
      target: 'v.ratio',
    })
  })
})

// Each read parses the views in the connector's worker: seconds on a busy machine.
describe('a live read', { timeout: 60_000 }, () => {
  it('sends only the two read statements, with the token to the account only', async () => {
    const snapshot = await read()
    expect(snapshot.definitions.length).toBe(15)
    expect(snapshot.complete).toBe(true)
    expect(account.requests.map((request) => request.statement)).toEqual([
      `SHOW SEMANTIC VIEWS IN SCHEMA ${DATABASE}.${SCHEMA.toLowerCase()}`,
      `SELECT SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('"${DATABASE}"."${SCHEMA}"."SHOP_RETURNS"')`,
      `SELECT SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('"${DATABASE}"."${SCHEMA}"."TPCH_REV_ANALYSIS"')`,
    ])
    for (const request of account.requests) {
      expect(request.method).toBe('POST')
      expect(request.authorization).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/)
      expect(request.body).not.toContain('PRIVATE KEY')
    }
    // No role or warehouse was named, so none is sent.
    expect(JSON.parse(account.requests[0]!.body)).toEqual({
      statement: expect.any(String) as unknown,
      timeout: 60,
    })
  })

  it('waits for a statement Snowflake answers later, at its own address', async () => {
    account.answerLater()
    const snapshot = await read()
    expect(snapshot.definitions.length).toBe(15)
    const polls = account.requests.filter((request) => request.method === 'GET')
    expect(polls.length).toBeGreaterThanOrEqual(6)
    for (const poll of polls) expect(poll.path).toMatch(/^\/api\/v2\/statements\/[0-9a-f-]+$/)
  })

  it('reads a result in several partitions, the later ones gzipped', async () => {
    account.partitionRows(1)
    const snapshot = await read()
    expect(snapshot.definitions.length).toBe(15)
    expect(account.requests.some((request) => /\?partition=1$/.test(request.path))).toBe(true)
  })

  it('refuses a gzipped partition that unzips past the cap', async () => {
    account.partitionRows(1)
    account.padPartitions(21_000_000)
    const error = await failure(read())
    expect(error.warnings[0]).toEqual({ code: 'unreadable_file', target: 'address' })
  })

  it('never asks for a view whose name holds a control character', async () => {
    account.setView('BAD\nNAME', 'name: BAD\ntables: []\n')
    try {
      const snapshot = await read()
      expect(snapshot.warnings).toContainEqual({
        code: 'snowflake.unreadable_view',
        target: 'BAD\nNAME',
      })
      expect(account.requests.some((request) => request.statement?.includes('BAD'))).toBe(false)
    } finally {
      account.dropView('BAD\nNAME')
    }
  })

  it('ends unchanged when every view is as the last read found it', async () => {
    const first = await read()
    expect(first.cursor).toBeDefined()
    const again = await read({}, first.cursor)
    expect(again).toMatchObject({ unchanged: true, complete: true, definitions: [] })
    account.setView(
      'EXTRA',
      'name: EXTRA\ntables:\n  - name: T\n    metrics:\n      - name: N\n        expr: COUNT(*)\n',
    )
    try {
      const next = await read({}, first.cursor)
      expect(next.unchanged).toBeUndefined()
      expect(next.definitions.map((definition) => definition.ref)).toContain('snowflake:extra.t/n')
    } finally {
      account.dropView('EXTRA')
    }
  })

  it('says when Snowflake asks for a warehouse, and sends the one named, as Snowflake stores it', async () => {
    account.requireWarehouse()
    const error = await failure(read())
    expect(error.warnings[0]).toEqual({ code: 'snowflake.warehouse_needed', target: 'warehouse' })
    expect(error.errorClass).toBe('config')
    const snapshot = await read({ warehouse: 'footnote_xs', role: '"Reader Role"' })
    expect(snapshot.definitions.length).toBe(15)
    expect(JSON.parse(account.requests.at(-1)!.body)).toMatchObject({
      warehouse: 'FOOTNOTE_XS',
      role: 'Reader Role',
    })
  })

  it('leaves out a view Snowflake will not give, and reads in part', async () => {
    account.setView('GONE', 'name: GONE\ntables: []\n')
    account.refuse(/"GONE"/, 422, { code: '002003' })
    try {
      const snapshot = await read()
      expect(snapshot.complete).toBe(false)
      expect(snapshot.definitions.length).toBe(15)
      expect(snapshot.warnings).toContainEqual({
        code: 'snowflake.unreadable_view',
        target: 'GONE',
      })
      expect(snapshot.cursor).toBeUndefined()
    } finally {
      account.dropView('GONE')
    }
  })

  it('says a schema the role cannot see is for an admin to fix', async () => {
    const error = await failure(read({ schema: 'ELSEWHERE' }))
    expect(error.warnings[0]).toEqual({ code: 'not_found', target: `${DATABASE}.ELSEWHERE` })
    expect(error.errorClass).toBe('config')
  })

  it('takes a refused key, too many requests and a server error as codes', async () => {
    const refused = await failure(
      connector.source(source({}, inventedKey().privateKey)).read({ cursor: null }),
    )
    expect(refused.warnings[0]).toEqual({ code: 'unauthorized', target: 'privateKey' })
    expect(refused.errorClass).toBe('config')
    account.refuse(/^SHOW/, 429)
    const busy = await failure(read())
    expect(busy.warnings[0]).toEqual({ code: 'rate_limited', target: 'address' })
    expect(busy.errorClass).toBe('transient')
    account.refuse(/^SHOW/, 503)
    const down = await failure(read())
    expect(down.warnings[0]).toEqual({ code: 'unreachable', target: 'address' })
    expect(down.errorClass).toBe('transient')
  })

  it('says what is wrong with a key it cannot sign with, before reaching Snowflake', async () => {
    const pkcs1 = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    }).privateKey
    const report = await connector.check(source({}, pkcs1))
    expect(report.steps).toEqual([expect.objectContaining({ id: 'key', status: 'failed' })])
    expect(account.requests).toEqual([])
  })

  it('names the fingerprint to compare when Snowflake refuses the key', async () => {
    const stranger = inventedKey()
    const report = await connector.check(source({}, stranger.privateKey))
    expect(report.steps.map((step) => [step.id, step.status])).toEqual([
      ['key', 'ok'],
      ['sign-in', 'failed'],
    ])
    expect(report.steps[1]!.fix).toContain(stranger.fingerprint)
  })
})
