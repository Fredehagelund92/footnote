import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  checkReleaseEntry,
  parseImage,
  releaseEntry,
  releaseNotes,
} from '../../scripts/release-notes.ts'

/*
  The notes of a GitHub Release (scripts/release-notes.ts) are made from the version's entry in
  What's new (docs/help/changelog.md), written by hand in the shape docs/help/README.md gives.
*/

const whatsNew = `---
title: What's new
line: Changes people notice, newest first.
reviewed: 2026-11-14
---

## 0.2.0

2026-11-14

Every list sorts both ways. See [Lists](lists.md#sorting) and [the site](https://example.com/a.md).

- A question that was not looked up says so.

## Lists sort both ways

2026-11-13

A change between releases.

## 0.1.10

2026-11-10

A fix.

## 0.1.0, the first release

2026-10-31

The first release.
`

const script = fileURLToPath(new URL('../../scripts/release-notes.ts', import.meta.url))
const digest = (character: string) => `sha256:${character.repeat(64)}`
const images = [
  { role: 'service', name: 'ghcr.io/fredehagelund92/footnote', digest: digest('a') },
  { role: 'web', name: 'ghcr.io/fredehagelund92/footnote-web', digest: digest('b') },
] as const

describe("the What's new entry of a version", () => {
  it('is what it says under its heading and its day, up to the next entry', () => {
    expect(releaseEntry(whatsNew, '0.2.0')).toBe(
      [
        'Every list sorts both ways. See [Lists](lists.md#sorting) and [the site](https://example.com/a.md).',
        '',
        '- A question that was not looked up says so.',
      ].join('\n'),
    )
  })

  it('reads a heading that goes on after the version, and the last entry of the page', () => {
    expect(releaseEntry(whatsNew, '0.1.0')).toBe('The first release.')
  })

  it('names the version exactly: 0.1.1 is not 0.1.10, and a dot is not any character', () => {
    expect(releaseEntry(whatsNew, '0.1.1')).toBeUndefined()
    expect(releaseEntry(whatsNew, '0.1.10')).toBe('A fix.')
    expect(releaseEntry(whatsNew.replace('## 0.1.0,', '## 0x1y0,'), '0.1.0')).toBeUndefined()
    // Every other character the pattern language reads is plain text too.
    expect(releaseEntry(whatsNew.replace('## 0.1.0,', '## 0.1.0-rc+1,'), '0.1.0-rc+1')).toBe(
      'The first release.',
    )
    expect(releaseEntry(whatsNew, '0.1.(0|10)')).toBeUndefined()
  })

  it('is missing when only a change between releases names it', () => {
    expect(releaseEntry('## Lists in 0.3.0\n\n2026-11-15\n\nText.\n', '0.3.0')).toBeUndefined()
    expect(() => checkReleaseEntry(whatsNew, '0.3.0')).toThrow(
      'docs/help/changelog.md has no entry for 0.3.0.',
    )
    expect(() => checkReleaseEntry(whatsNew, '0.2.0')).not.toThrow()
  })
})

describe('the release notes', () => {
  const notes = releaseNotes({
    version: '0.2.0',
    repository: 'Fredehagelund92/footnote',
    whatsNew,
    images,
  })
  const at = 'https://github.com/Fredehagelund92/footnote/blob/v0.2.0'

  it('are the entry, how to run it, every change and the images', () => {
    expect(notes).toBe(
      [
        `Every list sorts both ways. See [Lists](${at}/docs/help/lists.md#sorting) and [the site](https://example.com/a.md).`,
        '',
        '- A question that was not looked up says so.',
        '',
        `To run it, follow [Try it](${at}/README.md#try-it) in the README at this tag. Every change is in [CHANGELOG.md](${at}/CHANGELOG.md).`,
        '',
        '## Images',
        '',
        'Each is built for linux/amd64 and linux/arm64, with an SBOM and the build provenance.',
        '',
        '| Image | Pull | Digest |',
        '| --- | --- | --- |',
        `| The service | \`ghcr.io/fredehagelund92/footnote:0.2.0\` | \`${digest('a')}\` |`,
        `| The web app | \`ghcr.io/fredehagelund92/footnote-web:0.2.0\` | \`${digest('b')}\` |`,
        '',
        'Check that an image was built by this repository, from this tag:',
        '',
        '```sh',
        'gh attestation verify oci://ghcr.io/fredehagelund92/footnote:0.2.0 --repo Fredehagelund92/footnote',
        '```',
        '',
      ].join('\n'),
    )
  })

  it('never name the product the repository had before', () => {
    // The former name, spelled by its letters' codes so this file does not say it.
    expect(notes).not.toMatch(new RegExp(String.fromCharCode(104, 101, 101, 100), 'i'))
  })

  it("fail when What's new has no entry for the tag", () => {
    expect(() => releaseNotes({ version: '0.3.0', repository: 'o/r', whatsNew, images })).toThrow(
      'docs/help/changelog.md has no entry for 0.3.0.',
    )
  })
})

describe('an image argument', () => {
  it('is a role, a name and a sha256 digest', () => {
    expect(parseImage(`web=ghcr.io/o/footnote-web@${digest('c')}`)).toEqual({
      role: 'web',
      name: 'ghcr.io/o/footnote-web',
      digest: digest('c'),
    })
  })

  it.each([
    `cube=ghcr.io/o/footnote@${digest('c')}`,
    'service=ghcr.io/o/footnote:0.1.0',
    'service=ghcr.io/o/footnote@sha256:short',
  ])('refuses %s', (argument) => {
    expect(() => parseImage(argument)).toThrow('Not an image')
  })
})

describe('the script', () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

  it('fails and says why when this checkout has no entry for the version', () => {
    const notes = run('99.0.0', 'o/r')
    expect(notes.status).toBe(1)
    expect(notes.stderr).toContain('docs/help/changelog.md has no entry for 99.0.0.')
    const check = run('--check', '99.0.0')
    expect(check.status).toBe(1)
    expect(check.stderr).toContain('docs/help/changelog.md has no entry for 99.0.0.')
  })

  // So a release pull request, which raises the version, fails CI until What's new has its entry.
  it("passes the check for the version in package.json, which What's new must have", () => {
    const { version } = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { version: string }
    const check = run('--check', version)
    expect(check.stderr).toBe('')
    expect(check.status).toBe(0)
  })
})
