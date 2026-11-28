// Writes the draft card (Route 2 spike), the one MCP App view the MCP server serves, as one file:
//   src/server/mcp/draft-card.html   the view (src/web/mcp-apps), bundled, with the tokens it
//                                    uses from src/web/styles/tokens.css, light and dark, and a
//                                    content security policy that lets it load nothing
// The service image runs src as it is, with no build step and no esbuild, so the file is
// generated here and committed; the server adds the product's font when it serves it.
// tests/server/mcp/apps.test.ts fails when it is out of date. Run `npm run apps:generate`.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = new URL('../', import.meta.url)
const read = (path: string) => readFile(new URL(path, root), 'utf8')
export const draftCardPath = 'src/server/mcp/draft-card.html'
/** Where the server puts the product's font (src/server/mcp/apps.ts). */
export const FONT_SLOT = '<!-- font -->'

/**
 * The custom properties `css` uses, and those their values use, from tokens.css: the light value
 * is the first one outside the dark theme, the dark value the one inside it, if it has its own.
 */
export function tokensFor(css: string, tokens: string) {
  const open = tokens.indexOf('.dark {')
  const close = tokens.indexOf('\n  }', open)
  const declarations = (text: string): [string, string][] =>
    [...text.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()])
  const dark = new Map(declarations(tokens.slice(open, close)))
  const light = new Map<string, string>()
  for (const [name, value] of declarations(tokens.slice(0, open) + tokens.slice(close)))
    if (!light.has(name)) light.set(name, value)
  const used = new Set<string>()
  const visit = (text: string) => {
    for (const [, name] of text.matchAll(/var\((--[\w-]+)\)/g)) {
      if (used.has(name!)) continue
      const value = light.get(name!)
      if (value === undefined) throw new Error(`${name} is not a token in tokens.css`)
      used.add(name!)
      visit(value)
      visit(dark.get(name!) ?? '')
    }
  }
  visit(css)
  const block = (selector: string, values: [string, string][]) =>
    `${selector}{${values.map(([name, value]) => `${name}:${value}`).join(';')}}`
  const names = [...used].sort()
  return [
    block(
      ':root',
      names.map((name) => [name, light.get(name)!]),
    ),
    block(
      ':root.dark',
      names.filter((name) => dark.has(name)).map((name) => [name, dark.get(name)!]),
    ),
  ].join('\n')
}

/** The card as one HTML file, its script allowed by its hash and nothing allowed to load. */
export async function draftCardHtml(): Promise<string> {
  const css = await read('src/web/mcp-apps/draft-card.css')
  const styles = `${tokensFor(css, await read('src/web/styles/tokens.css'))}\n${css.replace(/\/\*[\s\S]*?\*\/\n*/g, '')}`
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL('src/web/mcp-apps/draft-card.ts', root))],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    logLevel: 'silent',
  })
  // A closing script tag inside the script would end it early.
  const script = bundled.outputFiles[0]!.text.trim().replaceAll('</script', '<\\/script')
  const hash = createHash('sha256').update(script).digest('base64')
  const policy = [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    'font-src data:',
    'img-src data:',
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>Draft</title>
${FONT_SLOT}
<style>
${styles.trim()}
</style>
</head>
<body>
<main id="card" aria-live="polite"></main>
<script>${script}</script>
</body>
</html>
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(new URL(draftCardPath, root), await draftCardHtml())
  console.log(`wrote ${draftCardPath}`)
}
