import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/*
  The notes of a GitHub Release (.github/workflows/release.yml, docs/releasing.md):

    node scripts/release-notes.ts <version> <owner/repo> service=<image@digest> web=<image@digest>

  prints them. They are the version's entry in What's new (docs/help/changelog.md), written by hand
  before the release pull request merges, how to run it, a link to every change in CHANGELOG.md at
  the tag, and the two images with their digests and how to check where they were built.

    node scripts/release-notes.ts --check <version>

  only checks that What's new has the entry. The release workflow runs it before any image is
  built, so a release without its entry never gets one.
*/

export type ReleaseImage = { role: 'service' | 'web'; name: string; digest: string }

const roles: Record<ReleaseImage['role'], string> = {
  service: 'The service',
  web: 'The web app',
}

const isoDay = /^\d{4}-\d{2}-\d{2}$/

/**
 * What the What's new entry of `version` says, without its heading or its day, or undefined when
 * there is none. A release's entry is headed with its version, such as `## 0.2.0` or
 * `## 0.1.0, the first release`, then its day on a line of its own (docs/help/README.md).
 */
export function releaseEntry(whatsNew: string, version: string): string | undefined {
  const lines = whatsNew.split('\n')
  // The version as plain text: every character the pattern language reads is escaped.
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const heading = new RegExp(`^## ${escaped}(?:[ ,]|$)`)
  const start = lines.findIndex((line) => heading.test(line))
  if (start < 0) return undefined
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  const body = lines.slice(start + 1, end < 0 ? undefined : end)
  const day = body.findIndex((line) => line.trim() !== '')
  if (day >= 0 && isoDay.test(body[day]!.trim())) body.splice(day, 1)
  return body
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function missing(version: string): Error {
  return new Error(
    `docs/help/changelog.md has no entry for ${version}. Write one, headed "## ${version}", before the release pull request merges (docs/releasing.md).`,
  )
}

/** Throws when What's new has no entry for `version`. */
export function checkReleaseEntry(whatsNew: string, version: string): void {
  if (releaseEntry(whatsNew, version) === undefined) throw missing(version)
}

export function releaseNotes({
  version,
  repository,
  whatsNew,
  images,
}: {
  version: string
  repository: string
  whatsNew: string
  images: readonly ReleaseImage[]
}): string {
  const entry = releaseEntry(whatsNew, version)
  if (entry === undefined) throw missing(version)
  const tag = `v${version}`
  const at = `https://github.com/${repository}/blob/${tag}`
  const [first] = images
  return [
    // A link to another help page goes to that page at the tag.
    entry.replace(
      /\]\((?![a-z][a-z0-9+.-]*:|#|\/)([^)\s]+\.md(?:#[^)\s]*)?)\)/gi,
      `](${at}/docs/help/$1)`,
    ) || 'No change people notice.',
    '',
    `To run it, follow [Try it](${at}/README.md#try-it) in the README at this tag. Every change is in [CHANGELOG.md](${at}/CHANGELOG.md).`,
    '',
    '## Images',
    '',
    'Each is built for linux/amd64 and linux/arm64, with an SBOM and the build provenance.',
    '',
    '| Image | Pull | Digest |',
    '| --- | --- | --- |',
    ...images.map(
      (image) => `| ${roles[image.role]} | \`${image.name}:${version}\` | \`${image.digest}\` |`,
    ),
    ...(first
      ? [
          '',
          'Check that an image was built by this repository, from this tag:',
          '',
          '```sh',
          `gh attestation verify oci://${first.name}:${version} --repo ${repository}`,
          '```',
        ]
      : []),
    '',
  ].join('\n')
}

/** `service=ghcr.io/owner/footnote@sha256:...` as an image. */
export function parseImage(argument: string): ReleaseImage {
  const match = /^(service|web)=([^@\s]+)@(sha256:[0-9a-f]{64})$/.exec(argument)
  const [, role, name, digest] = match ?? []
  if ((role !== 'service' && role !== 'web') || !name || !digest)
    throw new Error(`Not an image: ${argument} (want service=<name>@sha256:<digest>)`)
  return { role, name, digest }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const check = args[0] === '--check'
  const [version, repository, ...images] = check ? args.slice(1) : args
  if (!version || (!check && !repository)) {
    console.error(
      'Usage: node scripts/release-notes.ts <version> <owner/repo> service=<image@digest> web=<image@digest>\n' +
        '       node scripts/release-notes.ts --check <version>',
    )
    process.exitCode = 2
  } else {
    try {
      const whatsNew = readFileSync(new URL('../docs/help/changelog.md', import.meta.url), 'utf8')
      if (check) {
        checkReleaseEntry(whatsNew, version)
        console.log(`docs/help/changelog.md has an entry for ${version}.`)
      } else
        process.stdout.write(
          releaseNotes({
            version,
            repository: repository!,
            whatsNew,
            images: images.map(parseImage),
          }),
        )
    } catch (error) {
      console.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
    }
  }
}
