/*
  When the demo on Vercel builds (vercel.json, deploy/vercel/README.md): every production push.
  Pure, so the tests can reach every rule; scripts/vercel-ignore.ts runs it. No imports: the
  ignored build step runs before the install.
*/

/**
 * Whether a deployment of the app builds. As for the site (site/lib/vercel.ts), a redeploy of the
 * commit already deployed builds, and so does production's first deployment. Past that, production
 * builds every push and a pull request or another branch builds nothing. Whatever is missing a
 * commit builds.
 */
export function appShouldBuild({
  production,
  previous,
  current,
}: {
  production: boolean
  previous: string | undefined
  current: string | undefined
}): boolean {
  if (previous && previous === current) return true
  return production
}
