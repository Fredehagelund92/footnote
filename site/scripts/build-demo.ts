import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { readSettings } from '../lib/settings.ts'

/*
  The browser demo, a step of `npm run build` after the landing page and the docs (README.md, "The
  browser demo"): the web app on its mock binding, built by the app's own Vite from the repository's
  root, into dist/demo, to be served under the site's path at /demo/. It runs in the reader's tab
  on the invented company, with nothing behind it, and says so on every screen
  (src/web/api/mock/browser-demo.ts). It needs the app's packages: `npm ci` at the repository's root.
  With SITE_DEMO=off the build leaves it out, as scripts/vercel-build.ts builds a release's docs.
*/

const site = resolve(import.meta.dirname, '..')
const repository = resolve(site, '..')
const settings = readSettings(process.env)
const out = join(site, 'dist/demo')

if (!settings.demo) {
  rmSync(out, { recursive: true, force: true })
  console.log('The browser demo is left out (SITE_DEMO=off).')
} else {
  const vite = join(repository, 'node_modules/.bin/vite')
  if (!existsSync(vite))
    throw new Error(
      "The browser demo is built with the app's packages: run npm ci at the repository's root first, or set SITE_DEMO=off.",
    )
  const base = `${settings.root}/demo/`
  execFileSync(
    vite,
    [
      'build',
      '--base',
      base,
      '--outDir',
      out,
      '--emptyOutDir',
      '--sourcemap',
      'false',
      '--logLevel',
      'warn',
    ],
    {
      cwd: repository,
      stdio: 'inherit',
      // The mock binding, whatever the shell says, as a production build.
      env: { ...process.env, NODE_ENV: 'production', VITE_API_MODE: '', VITE_BROWSER_DEMO: 'on' },
    },
  )
  console.log(`The browser demo, at ${base}.`)
}
