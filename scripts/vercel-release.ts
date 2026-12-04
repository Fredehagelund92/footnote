/*
  When the demo on Vercel builds (vercel.json, deploy/vercel/README.md): every production push, bar
  one that brings a migration. Pure, so the tests can reach every rule; scripts/vercel-ignore.ts
  runs it. No imports: the ignored build step runs before the install.
*/

/**
 * Whether a deployment of the app builds. As for the site (site/lib/vercel.ts), a redeploy of the
 * commit already deployed builds, and so does production's first deployment. Past that, production
 * builds every push and a pull request or another branch builds nothing. One push on production
 * waits: the demo runs no migrations when it starts, so a commit that changes db/migrations
 * compared with the one deployed now would break the live demo until the owner migrates and deploys
 * from the CLI, which carries no commits and so builds. A dashboard redeploy of the skipped commit
 * is compared with the same deployed commit and skipped again. Whatever git cannot tell builds.
 */
export function appShouldBuild({
  production,
  previous,
  current,
  migrates,
}: {
  production: boolean
  previous: string | undefined
  current: string | undefined
  /** Whether db/migrations changed between the commit deployed now and this one, or undefined when git could not say. */
  migrates: boolean | undefined
}): boolean {
  if (previous && previous === current) return true
  if (!production) return false
  if (!previous || !current) return true
  return migrates !== true
}
