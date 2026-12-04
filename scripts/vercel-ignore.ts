import { execFileSync } from 'node:child_process'
import { repository } from '../site/lib/repository.ts'
import { appShouldBuild } from './vercel-release.ts'

/*
  Vercel's ignored build step for the demo (vercel.json): exit 1 to build, 0 to skip. It runs
  before the install, so it uses nothing but Node and git. Production builds every push except one
  that brings a migration (scripts/vercel-release.ts).
*/

const env = process.env
const previous = env.VERCEL_GIT_PREVIOUS_SHA
const current = env.VERCEL_GIT_COMMIT_SHA
const repo =
  env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG
    ? `https://github.com/${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}.git`
    : `${repository}.git`
const root = new URL('../', import.meta.url)

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

/**
 * Whether db/migrations changed between the commit deployed now and this one, or undefined when
 * that cannot be read. Vercel's shallow clone may lack the commit deployed now: fetch that one.
 */
function migrates(from: string, to: string): boolean | undefined {
  const changed = () => git('diff', '--name-only', from, to, '--', 'db/migrations').trim() !== ''
  try {
    try {
      return changed()
    } catch {
      git('fetch', '--depth=1', '--no-tags', repo, from)
      return changed()
    }
  } catch {
    return undefined
  }
}

const production = env.VERCEL_ENV === 'production'
const compared = production && previous && current && previous !== current
const build = appShouldBuild({
  production,
  previous,
  current,
  migrates: compared ? migrates(previous, current) : undefined,
})
console.log(
  build
    ? `The app builds ${current ?? 'this commit'}: its first deployment, a redeploy or a production push.`
    : production
      ? `No build for ${current}: db/migrations differs from ${previous}, the commit deployed now, and the demo runs no migrations when it starts. Every push stays skipped until the deployed commit changes: migrate the demo database, then deploy from the CLI (vercel deploy --prod, deploy/vercel-container/README.md steps 3 and 4), which carries no git commits and builds. Redeploy in the Vercel dashboard is skipped again.`
      : 'Only production builds the app: no build.',
)
process.exit(build ? 1 : 0)
