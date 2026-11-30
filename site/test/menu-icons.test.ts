import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { iconSvg, menuIcons } from '../lib/menu-icons.ts'
import { repoRoot, runAndExtend, sidebar, sitePages } from '../lib/pages.ts'

describe('the icons on the sidebar', () => {
  const groups = sidebar(sitePages()).filter((entry) => 'items' in entry)

  it('are one for each top row: a hub or a label, and none for the groups inside Run and extend', () => {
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

  it('are hidden from a screen reader, in the colour of the words beside them', () => {
    const svg = iconSvg(menuIcons.Inbox!)
    expect(svg).toContain('aria-hidden="true"')
    expect(svg).toContain('stroke="currentColor"')
    expect(runAndExtend).toBe('Run and extend')
  })
})
