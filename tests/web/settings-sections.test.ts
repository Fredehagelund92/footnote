// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { settingsSections } from '@/components/settings-nav'
import {
  landingOf,
  mayOpenSettings,
  memberSections,
  settingsHref,
  settingsSectionIds,
} from '@/lib/settings-access'

// The settings navigation lists every section of Settings, in the order the sections are named once.
// A link into Settings is drawn only for someone the section opens for.

describe('the settings navigation', () => {
  it('lists exactly the sections of Settings, in order', () => {
    expect(settingsSections.flatMap((group) => group.items.map((item) => item.id))).toEqual([
      ...settingsSectionIds,
    ])
  })
})

describe('who may open a Settings address', () => {
  const admin = { admin: true, owns: [] }
  const owner = { admin: false, owns: ['sales'] }
  const member = { admin: false, owns: [] }

  it('opens every address to an admin', () => {
    for (const path of [
      '/settings/advanced',
      '/settings/hosting',
      '/settings/integrations/cube',
      '/settings/domains/new',
    ])
      expect(mayOpenSettings(path, admin)).toBe(true)
  })

  it("opens an owner's domains, people and agents, but no new domain", () => {
    for (const path of [
      '/settings',
      '/settings/domains',
      '/settings/domains/sales',
      '/settings/people',
    ])
      expect(mayOpenSettings(path, owner)).toBe(true)
    for (const path of [
      '/settings/general',
      '/settings/advanced',
      '/settings/hosting',
      '/settings/integrations/cube?state=suggestions',
      '/settings/domains/new?setup=1',
    ])
      expect(mayOpenSettings(path, owner)).toBe(false)
  })

  it('opens the domains and agents to a member, to read, but no new domain and no people', () => {
    for (const path of [
      '/settings',
      '/settings/agents',
      '/settings/domains',
      '/settings/domains/sales',
    ])
      expect(mayOpenSettings(path, member)).toBe(true)
    for (const path of [
      '/settings/domains/new',
      '/settings/domains/new?setup=1',
      '/settings/people',
      '/settings/general',
      '/settings/integrations',
      '/settings/hosting',
      '/settings/advanced',
    ])
      expect(mayOpenSettings(path, member)).toBe(false)
  })

  it('lists the sections each kind of person has, and where Settings opens for them', () => {
    expect(memberSections(true)).toEqual(['domains', 'people', 'agents'])
    expect(memberSections(false)).toEqual(['domains', 'agents'])
    expect(landingOf(true)).toBe('domains')
    expect(landingOf(false)).toBe('agents')
    expect(settingsHref(admin)).toBe('/settings')
    expect(settingsHref(owner)).toBe('/settings/domains')
    expect(settingsHref(member)).toBe('/settings/agents')
  })

  it('leaves addresses outside Settings to their own pages', () => {
    expect(mayOpenSettings('/inbox?card=x', member)).toBe(true)
  })
})
