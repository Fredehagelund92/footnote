import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { iconSvg, menuIconRules, menuIcons } from '../lib/menu-icons.ts'
import { repoRoot, runAndExtend, sidebar, sitePages } from '../lib/pages.ts'

describe('the icons on the sidebar', () => {
  const groups = sidebar(sitePages()).filter((entry) => 'items' in entry)

  it('are one for each section label, and none for the groups inside Run and extend', () => {
    expect(Object.keys(menuIcons).sort()).toEqual(groups.map(({ label }) => label).sort())
  })

  it("come from the library at the app's version", () => {
    const version = (file: string, name: string) =>
      (JSON.parse(readFileSync(file, 'utf8')).dependencies as Record<string, string>)[name]
    expect(version(join(process.cwd(), 'package.json'), 'lucide')).toBe(
      version(join(repoRoot, 'package.json'), 'lucide-react'),
    )
  })

  it('draw at the default stroke of 2, in a box of 24 units', () => {
    const svg = iconSvg(menuIcons.Ask!)
    expect(svg).toContain('viewBox="0 0 24 24"')
    expect(svg).toContain('stroke-width="2"')
  })

  it("are a rule for each section label, by its place in the sidebar, and none for a page's row", () => {
    const rules = menuIconRules(
      sidebar(sitePages()).map((entry) => ({
        type: 'items' in entry ? 'group' : 'link',
        label: 'label' in entry ? entry.label : entry.slug,
      })),
    ).split('\n')
    expect(rules).toHaveLength(8)
    expect(rules[0]).toContain('li:nth-child(1) > details > summary .group-label::before')
    expect(rules.at(-1)).toContain('li:nth-child(8)')
    for (const rule of rules) expect(rule).toMatch(/mask-image: url\("data:image\/svg\+xml,%3Csvg/)
    expect(runAndExtend).toBe('Run and extend')
  })
})
