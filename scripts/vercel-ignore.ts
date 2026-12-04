import { appShouldBuild } from './vercel-release.ts'

/*
  Vercel's ignored build step for the demo (vercel.json): exit 1 to build, 0 to skip. It runs
  before the install, so it uses nothing but Node. Production builds every push
  (scripts/vercel-release.ts).
*/

const env = process.env
const build = appShouldBuild({
  production: env.VERCEL_ENV === 'production',
  previous: env.VERCEL_GIT_PREVIOUS_SHA,
  current: env.VERCEL_GIT_COMMIT_SHA,
})
console.log(
  build
    ? `The app builds ${env.VERCEL_GIT_COMMIT_SHA ?? 'this commit'}: its first deployment, a redeploy or a production push.`
    : 'Only production builds the app: no build.',
)
process.exit(build ? 1 : 0)
