import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { webClassRules } from '../../eslint.class-rules.js'

/**
 * The class rules of the web app (eslint.class-rules.js, `webClassRules`), against samples:
 * every class in the first list must be flagged by its rule, and no rule may flag a class in the
 * second. The second list is the scales design contract v2 allows: half steps,
 * margins, the six text sizes, the two text greys, the five corners, weights 400 to 700, and the
 * tokens by name.
 */

const mustFlag: [string, string][] = [
  // Arbitrary values outside the allowlist (contract 2.4)
  ['text-[13px]', 'arbitrary-value'],
  ['p-[13px]', 'arbitrary-value'],
  ['md:w-[280px]', 'arbitrary-value'],
  ['data-[state=open]:p-[13px]', 'arbitrary-value'],
  ['[&_svg]:size-[18px]', 'arbitrary-value'],
  ['bg-[#fff]', 'arbitrary-value'],
  ['dark:text-[oklch(0.8_0.13_75)]', 'arbitrary-value'],
  ['bg-[color-mix(in_oklab,var(--muted)_45%,var(--background))]', 'arbitrary-value'],
  ['h-[calc(100dvh-56px)]', 'arbitrary-value'],
  ['grid-cols-[minmax(0,1fr)_auto]', 'arbitrary-value'],
  ['rounded-[3px]', 'arbitrary-value'],
  ['transition-[width_200ms]', 'arbitrary-value'],
  ['[mask-image:linear-gradient(#000,transparent)]', 'arbitrary-property'],
  ['[scrollbar-width:none]', 'arbitrary-property'],
  ['hover:[--x:3px]', 'arbitrary-property'],
  // Raw palette colours (contract 2.1)
  ['bg-red-500', 'raw-colour'],
  ['text-white', 'raw-colour'],
  ['bg-black/10', 'raw-colour'],
  ['dark:bg-green-950', 'raw-colour'],
  ['decoration-green-700/50', 'raw-colour'],
  // Layers by name (contract 2.5)
  ['z-50', 'numeric-z'],
  ['focus-visible:z-10', 'numeric-z'],
  ['z-[60]', 'numeric-z'],
  ['-z-10', 'numeric-z'],
  // Weights 400 to 700 (contract 2.3)
  ['font-light', 'font-weight'],
  ['font-black', 'font-weight'],
  ['hover:font-extrabold', 'font-weight'],
  // Motion (docs/design/motion.md, "Banned")
  ['duration-300', 'raw-motion'],
  ['delay-150', 'raw-motion'],
  ['duration-[220ms]', 'raw-motion'],
  ['transition-all', 'transition-all'],
  ['hover:transition-all', 'transition-all'],
  ['ease-in', 'easing'],
  ['ease-linear', 'easing'],
  ['ease-[cubic-bezier(0.4,0,1,1)]', 'easing'],
  ['scale-0', 'scale-from-nothing'],
  ['data-closed:scale-y-0', 'scale-from-nothing'],
  ['motion-reduce:transition-none', 'reduced-motion-override'],
  ['motion-reduce:shimmer-none', 'reduced-motion-override'],
  ['transition-[left,width]', 'layout-motion'],
  ['transition-[width]', 'layout-motion'],
  ['hover:transition-[top]', 'layout-motion'],
  ['transition-[opacity,height]', 'layout-motion'],
  ['animate-[bounce_1s_infinite]', 'own-keyframes'],
  ['animate-[wiggle_200ms]', 'own-keyframes'],
  // Viewport variants inside the dock (contract 3.6); eslint.config.js applies it there only
  ['md:flex', 'viewport-variant'],
  ['max-sm:hidden', 'viewport-variant'],
  ['dark:lg:hidden', 'viewport-variant'],
  ['min-[60rem]:grid', 'viewport-variant'],
  // Six text sizes (contract 2.3): what lies between the steps folds into one
  ['text-dense', 'text-size'],
  ['text-lg', 'text-size'],
  ['md:text-lg', 'text-size'],
  ['text-2xs', 'text-size'],
  ['text-5xs', 'text-size'],
  ['text-reading', 'text-size'],
  ['text-control-sm', 'text-size'],
  ['text-code', 'text-size'],
  ['text-hero', 'text-size'],
  ['text-4xl', 'text-size'],
  ['text-lg/7', 'text-size'],
  // Two text greys, ink and muted, never faded (contract 2.1)
  ['text-foreground/75', 'text-grey'],
  ['hover:text-foreground/90', 'text-grey'],
  ['text-sidebar-foreground/70', 'text-grey'],
  ['placeholder:text-muted-foreground/60', 'text-grey'],
  ['marker:text-muted-foreground/60', 'text-grey'],
  ['text-idle', 'text-grey'],
  ['text-[var(--idle)]', 'text-grey'],
  // Five corners (contract 2.2)
  ['rounded', 'radius'],
  ['rounded-lg', 'radius'],
  ['rounded-xl', 'radius'],
  ['rounded-4xl', 'radius'],
  ['rounded-t-lg', 'radius'],
  ['data-open:rounded-lg', 'radius'],
  ['rounded-tile', 'radius'],
  ['rounded-mark', 'radius'],
  ['rounded-inset', 'radius'],
  // One focus ring (contract 2.6)
  ['focus-visible:ring-1', 'focus-ring'],
  ['focus-visible:ring-2', 'focus-ring'],
  ['focus-visible:ring-ring/40', 'focus-ring'],
  ['focus-visible:ring-ring/25', 'focus-ring'],
  ['focus-visible:ring-offset-4', 'focus-ring'],
  ['focus-visible:outline-2', 'focus-ring'],
  // A soft fill is its colour at 8 percent (contract 2.1)
  ['bg-caution/12', 'soft-fill'],
  ['hover:bg-good/20', 'soft-fill'],
]

const mustNotFlag = `
  p-4 px-2.5 py-1.5 gap-1.5 gap-x-5 pt-0.5 mt-4 -mt-2 mx-auto ml-1 space-y-4 p-5 py-px
  size-4 h-2.5 w-20 max-w-96 min-w-0 w-full w-1/2 h-bar h-tool p-bar max-w-sheet max-w-wide max-w-reading
  text-xs text-sm text-base text-xl text-2xl text-3xl text-xs/relaxed md:text-xl text-left text-pretty
  text-foreground text-muted-foreground hover:text-foreground placeholder:text-muted-foreground
  font-normal font-medium font-semibold font-bold
  bg-primary text-primary-foreground text-muted-foreground border-input ring-ring/50
  focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset focus-visible:outline-none focus-visible:outline-hidden
  bg-mark-add decoration-mark-del-line text-good text-caution bg-caution/8 bg-good/8 border-caution/45
  bg-chip text-chip-foreground
  bg-[var(--mark-add)] decoration-[var(--mark-del-line)] max-w-(--container-sheet)
  rounded-frame rounded-surface rounded-composer rounded-xs rounded-sm rounded-md rounded-full
  rounded-none rounded-t-md rounded-l-sm rounded-b-frame rounded-(--cell-radius) rounded-s-(--cell-radius)
  z-base z-raised z-header z-overlay focus-visible:z-raised z-skip
  transition-colors transition-opacity transition-[translate,scale] transition-[border-color,box-shadow]
  duration-(--dur-2) delay-(--dur-3) ease-out ease-move ease-panel ease-in-out
  animate-[countdown_2.6s_linear_forwards] animate-[readfill_1s_linear_forwards] animate-spin
  animate-in fade-in-0 slide-in-from-top-1 motion-reduce:animate-none scale-95 scale-100
  [&_svg]:size-4 data-open:bg-accent data-[side=left]:p-4 group-data-[collapsible=icon]:hidden
  has-[>svg]:px-3 aria-[sort=ascending]:text-foreground @md:flex @min-[60rem]:grid
  [--cell-size:--spacing(8)] [--cell-radius:var(--radius-md)] p-0! sr-only truncate
`
  .split(/\s+/)
  .filter(Boolean)

const flaggedBy = (name: string) =>
  webClassRules.filter((rule) => new RegExp(rule.pattern).test(name)).map((rule) => rule.id)
/** Outside the dock, where eslint.config.js leaves viewport variants to the page. */
const outsideDock = (name: string) => flaggedBy(name).filter((id) => id !== 'viewport-variant')

describe('class rules of the web app (design contract v2)', () => {
  it.each(mustFlag)('flags %s with %s', (name, rule) => {
    if (rule === 'viewport-variant') expect(flaggedBy(name)).toContain(rule)
    else expect(outsideDock(name)).toEqual([rule])
  })

  it.each(mustNotFlag)('accepts %s', (name) => {
    expect(outsideDock(name)).toEqual([])
  })

  it('lets the dock read its container', () => {
    for (const name of ['@md:flex', '@min-[60rem]:grid', '@2xl/main:min-h-44', 'dark:bg-muted'])
      expect(flaggedBy(name), name).toEqual([])
  })

  it('has samples for every rule', () => {
    const sampled = new Set(mustFlag.map(([, rule]) => rule))
    expect(webClassRules.map((rule) => rule.id).filter((id) => !sampled.has(id))).toEqual([])
  })

  it('names the fix in every message', () => {
    for (const rule of webClassRules) expect(rule.message).toMatch(/\$0/)
  })
})

/**
 * Lint reads the classes of a className, cn() or cva(), not a class list kept in a constant
 * (`const chip = '...'`). The small system's rules (design contract 2: six text sizes, two text
 * greys, five corners, soft fills at 8 percent, and no arbitrary size or corner) also hold there:
 * every word of every string in src/web is read. The bare word `rounded` is left to lint, since a
 * sentence may say it.
 */
describe('the small system holds in every string of src/web', () => {
  const web = fileURLToPath(new URL('../../src/web', import.meta.url))
  const ids = ['text-size', 'text-grey', 'radius', 'soft-fill']
  const rules = webClassRules.filter((rule) => ids.includes(rule.id))
  const arbitrary = new RegExp(webClassRules.find((rule) => rule.id === 'arbitrary-value')!.pattern)
  const offList = (word: string) =>
    rules.some((rule) => new RegExp(rule.pattern).test(word)) ||
    (arbitrary.test(word) && /(?:^|:)!?(?:text|rounded(?:-[a-z]+)?)-\[/.test(word))

  const files = (readdirSync(web, { recursive: true }) as string[]).filter(
    (file) => /\.tsx?$/.test(file) && !file.endsWith('cn-tables.gen.ts'),
  )

  /** Every string and template part in a file. */
  function strings(file: string): string[] {
    const source = ts.createSourceFile(
      file,
      readFileSync(join(web, file), 'utf8'),
      ts.ScriptTarget.Latest,
    )
    const found: string[] = []
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) found.push(node.text)
      ts.forEachChild(node, visit)
    }
    visit(source)
    return found
  }

  /** Every word of every string and template in a file. */
  const words = (file: string) => strings(file).flatMap((text) => text.split(/\s+/))

  /** The owner's citation mark (trust surface S2): 17 px, 11 px text, a 5 px corner, an amber 10 percent edge. */
  const citeMark = ['rounded-[5px]', 'text-[11px]', 'bg-caution/10', 'group-hover:bg-caution/10']

  it('has no size, grey of text, corner or soft fill off the lists', () => {
    const off = files.flatMap((file) =>
      words(file)
        .filter((word) => word !== 'rounded')
        .filter((word) => !(file.endsWith('footnote/loop-nouns.tsx') && citeMark.includes(word)))
        .filter(offList)
        .map((word) => `${file}: ${word}`),
    )
    expect(off).toEqual([])
  })

  /**
   * A row that fills on hover keeps 8 px between its fill and its words, avatar or icon at the
   * sides, as the shared menu, select, command and sidebar rows do: a hand-written row at 4 or
   * 6 px reads as its face touching the grey. Buttons, chips and icon buttons are not rows.
   */
  it('gives every hover row 8 px at the sides', () => {
    const fill =
      /(?:^|\s)(?:[\w-]+:)*(?:hover|focus|data-highlighted|data-selected|data-active):bg-(?!transparent)/
    const tight = /(?:^|\s)-?(?:px|pl)-(?:0\.5|1|1\.5)(?:\s|$)/
    const exempt = /(?:^|\s)size-\d|place-items-center|justify-center|rounded-full|border(?:\s|$)/
    const buttons = [
      'pages/docs.tsx: flex items-center gap-1.5 rounded-md px-1.5 py-0.5', // Copy, in a code block's caption
      'components/obs/facet-rail.tsx: h-6 min-w-0 gap-1 border-transparent', // a value
      'components/obs/facet-rail.tsx: relative ml-auto flex h-6', // a value's count
      'components/obs/filter-bar.tsx: flex h-full min-w-0', // a part of a filter chip
    ]
    const off = files
      .flatMap((file) =>
        strings(file)
          .filter((text) => fill.test(text) && tight.test(text) && !exempt.test(text))
          .map((text) => `${file}: ${text}`),
      )
      .filter((row) => !buttons.some((button) => row.startsWith(button)))
    expect(off).toEqual([])
  })
})
