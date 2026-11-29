import { expect, it } from 'vitest'
import { demoLanding } from '@/lib/demo-profiles'
import { seedAgents } from '@/api/mock/data/agents'

// The demo opens as its landing person, so the Connect your AI line shows on first load: that
// person has no agent of their own in what the demo seeds.
it('the person the demo opens as has no agent connected', () => {
  expect(seedAgents.some((a) => a.who === demoLanding.name)).toBe(false)
})
