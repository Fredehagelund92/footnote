import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
  release-please writes CHANGELOG.md in the release pull request, from the commits since the last
  release (release-please-config.json, docs/releasing.md). Before the first release it went wrong
  in two ways, and this keeps both from coming back. Each check is shown failing, then run on the
  repository.
  - It reads only the newest 500 commits unless `commit-search-depth` says more. With
    `last-release-sha` at the start of the history, the oldest commits never reached the changelog.
  - A CHANGELOG.md with no version section, such as its title alone, is copied below the new
    section with its headings one level down, so the file ended in a stray `## Changelog`.
*/

const root = fileURLToPath(new URL('../../', import.meta.url))

/** How many commits release-please reads when the configuration does not say. */
const defaultSearchDepth = 500
/** What release-please looks for to put a new section above the last (its versionHeaderRegex). */
const versionSection = /\n###? v?[0-9[]/

type Config = { 'last-release-sha'?: string; 'commit-search-depth'?: number }

/** Why release-please would leave out commits since `last-release-sha`, or undefined. */
function searchDepthProblem(config: Config, commitsSince?: number): string | undefined {
  if (!config['last-release-sha']) return undefined
  const depth = config['commit-search-depth']
  if (depth === undefined)
    return `commit-search-depth is not set, so release-please reads only the newest ${defaultSearchDepth} commits`
  if (commitsSince !== undefined && commitsSince > depth)
    return `${commitsSince} commits since last-release-sha, but commit-search-depth reads ${depth}`
  return undefined
}

/** Why release-please would write a stray heading into CHANGELOG.md, or undefined. */
function changelogProblem(text: string | undefined): string | undefined {
  if (!text || versionSection.test(text)) return undefined
  return 'CHANGELOG.md has no version section, so release-please copies it below the new one'
}

/** The commits since `sha`, or undefined in a shallow clone, as CI checks out. */
function commitsSince(sha: string): number | undefined {
  const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], {
    cwd: root,
    encoding: 'utf8',
  })
  if (shallow.stdout.trim() !== 'false') return undefined
  const counted = spawnSync('git', ['rev-list', '--count', `${sha}..HEAD`], {
    cwd: root,
    encoding: 'utf8',
  })
  return counted.status === 0 ? Number(counted.stdout.trim()) : undefined
}

describe('release-please', () => {
  it('fails when it would leave out commits since last-release-sha', () => {
    expect(searchDepthProblem({ 'last-release-sha': 'abc123' })).toBe(
      'commit-search-depth is not set, so release-please reads only the newest 500 commits',
    )
    expect(
      searchDepthProblem({ 'last-release-sha': 'abc123', 'commit-search-depth': 500 }, 660),
    ).toBe('660 commits since last-release-sha, but commit-search-depth reads 500')
    expect(
      searchDepthProblem({ 'last-release-sha': 'abc123', 'commit-search-depth': 1000 }, 660),
    ).toBeUndefined()
    // After the first release last-release-sha goes, and the last release's tag bounds the commits.
    expect(searchDepthProblem({})).toBeUndefined()
  })

  it('fails on a CHANGELOG.md it would copy below the new section', () => {
    expect(changelogProblem('# Changelog\n')).toBe(
      'CHANGELOG.md has no version section, so release-please copies it below the new one',
    )
    // No file: release-please writes it fresh.
    expect(changelogProblem(undefined)).toBeUndefined()
    expect(
      changelogProblem(
        '# Changelog\n\n## [0.1.0](https://example.test/compare/v0.0.9...v0.1.0) (2026-12-10)\n',
      ),
    ).toBeUndefined()
    expect(
      changelogProblem('# Changelog\n\n## 0.1.0 (2026-11-02)\n\n### Features\n'),
    ).toBeUndefined()
  })

  it('reads every commit since last-release-sha, and finds a CHANGELOG.md it can write above', () => {
    const config = JSON.parse(readFileSync(`${root}release-please-config.json`, 'utf8')) as Config
    const sha = config['last-release-sha']
    expect(searchDepthProblem(config, sha ? commitsSince(sha) : undefined)).toBeUndefined()
    const changelog = `${root}CHANGELOG.md`
    expect(
      changelogProblem(existsSync(changelog) ? readFileSync(changelog, 'utf8') : undefined),
    ).toBeUndefined()
  })
})
