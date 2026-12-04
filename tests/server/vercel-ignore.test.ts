import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appShouldBuild } from '../../scripts/vercel-release.ts'

/** When the demo on Vercel builds (vercel.json, scripts/vercel-ignore.ts, deploy/vercel/README.md). */

const push = { production: true, previous: 'a', current: 'b' }

describe('the demo on Vercel', () => {
  it('builds every production push', () => {
    expect(appShouldBuild(push)).toBe(true)
  })

  it('builds nothing for a pull request or another branch', () => {
    expect(appShouldBuild({ ...push, production: false })).toBe(false)
    expect(appShouldBuild({ ...push, production: false, previous: undefined })).toBe(false)
  })

  it("builds a redeploy of the commit already deployed, and production's first deployment", () => {
    expect(appShouldBuild({ ...push, production: false, previous: 'b' })).toBe(true)
    expect(appShouldBuild({ ...push, previous: undefined })).toBe(true)
  })

  it('builds production when a commit is missing', () => {
    expect(appShouldBuild({ ...push, current: undefined })).toBe(true)
  })
})

/*
  Vercel runs the ignored build step before the install, so it must load with nothing but Node:
  copied alone, with no node_modules and no git, it still answers.
*/
describe('the ignored build step', () => {
  let scratch: string
  const files = ['scripts/vercel-ignore.ts', 'scripts/vercel-release.ts']

  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), 'vercel-ignore-'))
    for (const file of files) {
      mkdirSync(join(scratch, file, '..'), { recursive: true })
      cpSync(join(import.meta.dirname, '../..', file), join(scratch, file))
    }
  })

  afterAll(() => rmSync(scratch, { recursive: true, force: true }))

  const run = (env: Record<string, string>) =>
    spawnSync('node', ['scripts/vercel-ignore.ts'], {
      cwd: scratch,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, ...env },
    })

  it('loads without node_modules and builds a redeploy of the commit already deployed', () => {
    const redeploy = run({ VERCEL_GIT_PREVIOUS_SHA: 'abc123', VERCEL_GIT_COMMIT_SHA: 'abc123' })
    expect(redeploy.stderr).not.toContain('ERR_MODULE_NOT_FOUND')
    expect(redeploy.status).toBe(1)
    expect(redeploy.stdout).toContain('The app builds')
  })

  it('skips a pull request', () => {
    const preview = run({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_SHA: 'abc123' })
    expect(preview.status).toBe(0)
    expect(preview.stdout).toContain('Only production builds')
  })

  it('builds a production push', () => {
    const production = run({
      VERCEL_ENV: 'production',
      VERCEL_GIT_PREVIOUS_SHA: 'abc123',
      VERCEL_GIT_COMMIT_SHA: 'def456',
    })
    expect(production.status).toBe(1)
  })

  it('builds production when no commit is known', () => {
    expect(run({ VERCEL_ENV: 'production' }).status).toBe(1)
  })
})
