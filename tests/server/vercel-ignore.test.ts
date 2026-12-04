import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appShouldBuild } from '../../scripts/vercel-release.ts'

/** When the demo on Vercel builds (vercel.json, scripts/vercel-ignore.ts, deploy/vercel/README.md). */

const push = { production: true, previous: 'a', current: 'b', migrates: false }

describe('the demo on Vercel', () => {
  it('builds every production push that brings no migration', () => {
    expect(appShouldBuild(push)).toBe(true)
  })

  it('builds nothing on production for a push that changes db/migrations', () => {
    expect(appShouldBuild({ ...push, migrates: true })).toBe(false)
  })

  it('keeps skipping later pushes while the deployed commit is unchanged', () => {
    // After a skipped migration push the deployed commit stays `a`, so the next push still differs by it.
    expect(appShouldBuild({ ...push, current: 'c', migrates: true })).toBe(false)
  })

  it('builds nothing for a pull request or another branch, whatever it brings', () => {
    expect(appShouldBuild({ ...push, production: false })).toBe(false)
    expect(appShouldBuild({ ...push, production: false, previous: undefined })).toBe(false)
    expect(appShouldBuild({ ...push, production: false, migrates: undefined })).toBe(false)
  })

  it("builds a redeploy of the commit already deployed, and production's first deployment", () => {
    expect(appShouldBuild({ ...push, production: false, previous: 'b' })).toBe(true)
    expect(appShouldBuild({ ...push, previous: undefined, migrates: undefined })).toBe(true)
    expect(appShouldBuild({ ...push, current: undefined, migrates: undefined })).toBe(true)
  })

  it('builds production when git cannot tell', () => {
    expect(appShouldBuild({ ...push, migrates: undefined })).toBe(true)
  })
})

/*
  Vercel runs the ignored build step before the install, so it must load with nothing but Node:
  copied alone, with no node_modules, it still answers.
*/
describe('the ignored build step', () => {
  let scratch: string
  const files = ['scripts/vercel-ignore.ts', 'scripts/vercel-release.ts', 'site/lib/repository.ts']
  const commits: Record<string, string> = {}

  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), 'vercel-ignore-'))
    for (const file of files) {
      mkdirSync(join(scratch, file, '..'), { recursive: true })
      cpSync(join(import.meta.dirname, '../..', file), join(scratch, file))
    }
    // A history: a base, a push with no migration, and a push that adds one.
    const git = (...args: string[]) =>
      spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: scratch,
        encoding: 'utf8',
      }).stdout.trim()
    const commit = (name: string, file: string) => {
      mkdirSync(join(scratch, file, '..'), { recursive: true })
      writeFileSync(join(scratch, file), name)
      git('add', '-A')
      git('commit', '-m', name)
      commits[name] = git('rev-parse', 'HEAD')
    }
    git('init', '-q')
    commit('base', 'db/migrations/0001_first.sql')
    commit('code', 'src/app.ts')
    commit('migration', 'db/migrations/0002_second.sql')
    commit('later', 'src/later.ts')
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

  const sha = (name: string) => {
    const commit = commits[name]
    if (!commit) throw new Error(`no commit ${name}`)
    return commit
  }

  const production = (previous: string, current: string) =>
    run({
      VERCEL_ENV: 'production',
      VERCEL_GIT_PREVIOUS_SHA: sha(previous),
      VERCEL_GIT_COMMIT_SHA: sha(current),
    })

  it('builds a production push that changes no migration', () => {
    expect(production('base', 'code').status).toBe(1)
  })

  it('skips a production push that changes db/migrations, and a dashboard redeploy of it', () => {
    const push = production('code', 'migration')
    expect(push.status).toBe(0)
    expect(push.stdout).toContain('db/migrations differs from')
    // The dashboard's Redeploy of the skipped commit: the last built commit is still `code`.
    expect(production('code', 'migration').status).toBe(0)
  })

  it('builds a production deploy from the CLI, which carries no git commits', () => {
    const cli = run({ VERCEL_ENV: 'production' })
    expect(cli.status).toBe(1)
    expect(cli.stdout).toContain('The app builds')
  })

  it('skips a later push with no migration of its own while the deployed commit is unchanged', () => {
    const later = production('code', 'later')
    expect(later.status).toBe(0)
    expect(later.stdout).toContain('migrate the demo database, then deploy from the CLI')
    // Once the skipped commit is deployed, the pushes after it build again.
    expect(production('migration', 'later').status).toBe(1)
  })

  it('builds a production push when git cannot read the deployed commit', () => {
    const lost = run({
      VERCEL_ENV: 'production',
      VERCEL_GIT_PREVIOUS_SHA: '0'.repeat(40),
      VERCEL_GIT_COMMIT_SHA: sha('migration'),
      VERCEL_GIT_REPO_OWNER: 'nobody',
      VERCEL_GIT_REPO_SLUG: 'nothing',
      // The fetch for the lost commit goes nowhere, not to GitHub.
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'url.file:///nonexistent/.insteadOf',
      GIT_CONFIG_VALUE_0: 'https://github.com/',
    })
    expect(lost.status).toBe(1)
  })
})
