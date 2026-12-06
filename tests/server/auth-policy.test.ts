import { describe, expect, it } from 'vitest'
import { contract } from '../../src/contract/index.ts'
import type { Principal } from '../../src/contract/auth.ts'
import { can, createDevSignIn, policies } from '../../src/server/modules/auth/index.ts'

function operations(router: object, prefix = ''): string[] {
  return Object.entries(router).flatMap(([key, value]: [string, unknown]) => {
    const path = prefix ? `${prefix}.${key}` : key
    if (!value || typeof value !== 'object') return []
    return '~orpc' in value ? [path] : operations(value, path)
  })
}
const publicOperations = [
  'auth.methods',
  'auth.people',
  'auth.setUp',
  'auth.signIn',
  'invites.lookup',
  'schema.item',
]
// Owners of any area, and administrators; the service narrows to their areas.
// Also the area dashboards, test question upkeep, runs other than a proposal's, transcripts,
// scorecards, editions and gap status and notes (Quality design G13).
const maintainOperations = [
  // The replay of a topic: the service narrows it to the owners of the topic's domains.
  'obs.replay',
  // Observability's reads and saved views: the service narrows them to the owner's domains.
  'obs.agents',
  'obs.dimensions',
  'obs.values',
  'obs.feedback',
  'obs.summary',
  'obs.snapshots.list',
  'obs.snapshots.get',
  'obs.views.list',
  'obs.views.save',
  'obs.views.remove',
  // Saved questions: a domain's owners and administrators save, keep, remove and check them; row
  // security narrows each to the domains they manage.
  'savedQuestions.create',
  'savedQuestions.remove',
  'savedQuestions.keep',
  'savedQuestions.check',
  // Alerts: owners and administrators read the rules and what they raised, and an owner mutes a
  // rule for their own domains; row security and the service narrow each to what they manage.
  'alerts.rules',
  'alerts.mute',
  'alerts.raised',
  'evals.questions.import',
  'evals.runs.list',
  'editions.list',
  'editions.export',
  'areas.describe',
]
const adminOperations = [
  // Usage: tool calls, kinds of agent and model spend, for administrators only.
  'obs.usage',
  'obs.snapshots.take',
  // Alert rules: administrators turn them on and off and set their thresholds.
  'alerts.setRule',
  'roles.grant',
  // The drafts of people who left: counted and deleted unread (FR-139).
  'drafts.left',
  'drafts.clearLeft',
  'roles.revoke',
  'assignments.grant',
  'assignments.revoke',
  'operations.overview',
  'operations.run',
  'editions.rollback',
  'editions.rollbackPreview',
  'serving.setStop',
  'items.deleted',
  'areas.create',
  'areas.deleteEmpty',
  'areas.archived',
  'evals.automatic',
  'evals.runs.approve',
  'settings.list',
  'settings.set',
  // Write a first version for me: About our business is an administrator's setting.
  'about.draft',
  'models.checks',
  // Hosting: what the host set where it runs, read only; secrets only as set or not set.
  'hosting.list',
  'tools.set',
  'clients.list',
  'clients.save',
  // Admin and Member (FR-804): an admin changes a role, removes someone and undoes a removal.
  'members.setRole',
  'members.remove',
  'members.restore',
  // Every person's agents (security check F3): seen and disconnected by administrators only.
  'agentConnections.list',
  'agentConnections.disconnect',
  // Access keys for a bot or a scheduled job: made by administrators only.
  'accessKeys.create',
  'agents.rename',
  'agents.setTool',
  // Publishing without review (FR-421): only an administrator switches it for the workspace.
  'agentPolicies.state',
  'agentPolicies.switch',
  // Sources an administrator adds: their settings, secrets, test reads and Read again and Disconnect.
  'sources.types',
  'sources.get',
  'sources.add',
  'sources.update',
  'sources.groups',
  'sources.test',
  'sources.check',
  'sources.leftOut',
  'sources.read',
  'sources.remove',
  // Settings › Integrations: every source with how it is, its activity, and Pause reading.
  'sources.list',
  'sources.activity',
  'sources.pause',
]
/** FR-808: the history log is for administrators, and so is finding people for its filter. */
const auditOperations = ['audit.search', 'audit.export', 'audit.verify']
const readOperations = [
  // A person's own agents: every signed-in person answers their own sign-ins and lists and
  // disconnects their own apps (the service narrows to the person).
  'connections.request',
  'connections.decide',
  'connections.list',
  'connections.disconnect',
  // Every agent by name: an administrator sees and ends any, anyone else their own apps.
  'agents.list',
  'agents.revoke',
  // A policy to publish without review: the service lets an owner of the domain set
  // one, and whoever may turn it off do so (FR-421).
  'agentPolicies.forDomain',
  'agentPolicies.set',
  'agentPolicies.end',
  // Connect an agent's live line: a person's own sign-ins and declines (FR-418).
  'connect.pending',
  'proposals.create',
  'proposals.list',
  'proposals.get',
  'proposals.submit',
  'proposals.withdraw',
  'evals.runs.get',
  'evals.runs.cancel',
  'evals.runs.resume',
  'serving.stops',

  'auth.signOut',
  'auth.session',
  'me.get',
  // The workspace's name, which everyone signed in reads (FR-818).
  'workspace.get',
  'people.list',
  // People as Footnote v1 has them: anyone signed in reads them and the open invites. An owner
  // invites a member to their own domains and sets their owners; the service and row security
  // narrow to that, and to an invite's sender or an admin for sending it again or taking it back.
  'members.list',
  'members.activity',
  'invites.list',
  'invites.create',
  'invites.resend',
  'invites.revoke',
  'areas.setOwners',
  'areas.list',
  'gaps.get',
  // Context by time's asked marks: anyone signed in, each gap as FR-614 shows it to them.
  'gaps.asked',
  // Ask's Tell the owner: anyone signed in says something is missing, naming no one (FR-606 case 5).
  'gaps.report',
  'vocabulary.get',
  'vocabulary.search',
  // A dimension's values a page at a time, and the ones a value being written may not repeat.
  'vocabulary.valuePage',
  'vocabulary.heldValues',
  // Values of a dimension: anyone signed in adds them; an owner of its domain or an admin
  // publishes them, and anyone else's wait for one.
  'vocabulary.addValues',
  // A dimension's waiting values: read by whoever added them and whoever publishes them, who
  // publishes them on the dimension's page; the service checks who decides each.
  'vocabulary.waitingValues',
  'vocabulary.decideValues',
  // Changing and merging a value: the service narrows both to an owner of its domain or an admin.
  'vocabulary.changeValue',
  'vocabulary.mergeValues',
  'library.index',
  'search.all',
  'catalogue.list',
  // Terms and synonyms: the service narrows writes to owners of the term's domain and admins.
  'terms.list',
  'terms.create',
  'terms.update',
  'terms.delete',
  'terms.move',
  'terms.restore',
  'terms.deleted',
  'terms.history',
  'definitions.related',
  'definitions.setFamilyMeaning',
  'definitions.setFamilyUsual',
  'definitions.splitFamily',
  'definitions.joinFamily',
  'definitions.familyMeaningHistory',
  'definitions.familyChanges',
  // Conflicts: anyone signed in reads a pair they may read; the service checks each way of settling
  // it against the item it changes (an owner of it, or an admin).
  'conflicts.list',
  'conflicts.read',
  'conflicts.settle',
  // Context: the service narrows changes to owners of each item's domain and admins.
  'items.page',
  'items.markRead',
  'items.related',
  'items.compare',
  'items.restoreAsDraft',
  'items.publish',
  'items.bulkApply',
  'items.changes',
  'drafts.fromText',
  // Save as draft: the person's own draft, which only they read (FR-139).
  'drafts.save',
  // Try it in the editor: the draft is read as it is sent, and kept nowhere (FR-108).
  'drafts.tryIt',
  // Writing help writes in the person's own draft, as them; the service refuses it while it is off.
  'writingHelp.start',
  'writingHelp.turn',
  'inbox.feed',
  'inbox.names',
  'inbox.decideNames',
  'cards.markRead',
  'cards.decide',
  // Later: a person's own cards, only for them.
  'cards.later',
  'cards.bringBack',
  // Ask someone who knows: owners copy a card's link; anyone signed in reads and answers it.
  'questions.copy',
  'questions.read',
  'questions.answer',
  'comments.list',
  'comments.create',
  'comments.edit',
  'comments.remove',
  'comments.withdraw',
  'comments.resolve',
  'comments.markMentionsRead',
  'reactions.toggle',
  'threads.markRead',
  'setup.state',
  'review.sheet',
  'review.sheets',
  'review.markRead',
  'review.publish',
  'review.return',
  'review.close',
  'review.publishRead',
  'review.proposeRetirement',
  'decisions.undo',
  'imports.items',
  'connect.get',
  'tryIt.read',
  // The answer engine: Ask's look-up and Asked this week, and the reach of a draft the person
  // may read (the service checks the draft).
  'reports.create',
  'reports.mine',
  'ask.lookup',
  'ask.asked',
  // A person's rating of an answer, and taking it back (FR-712).
  'ask.rate',
  'ask.takeBack',
  // A chat shared as a link (FR-721): anyone signed in shares, opens and stops their own; row
  // security keeps the rest (who opens, while sharing is on, for how long).
  'sharedChats.create',
  'sharedChats.mine',
  'sharedChats.read',
  'sharedChats.stop',
  // Saved questions and how far a check got: anyone signed in reads, and someone who manages no
  // domain gets none (row security).
  'savedQuestions.list',
  'savedQuestions.status',
]

describe('policy matrix', () => {
  it('declares a policy for every executable contract operation', () => {
    expect(operations(contract).sort()).toEqual(Object.keys(policies).sort())
    expect(
      [
        ...publicOperations,
        ...adminOperations,
        ...auditOperations,
        ...maintainOperations,
        ...readOperations,
      ].sort(),
    ).toEqual(Object.keys(policies).sort())
  })
  it.each(['anonymous', 'contributor', 'owner', 'administrator'])(
    'evaluates every operation for %s',
    (role) => {
      const principal: Principal | null =
        role === 'anonymous'
          ? null
          : {
              id: 'person',
              name: 'Person',
              initials: 'P',
              permissions: {
                roles: role === 'administrator' ? [role] : [],
                assignments: role === 'owner' ? [{ areaId: 'finance', role }] : [],
              },
            }
      for (const operation of publicOperations)
        expect(can(principal, operation), operation).toBe(true)
      for (const operation of readOperations)
        expect(can(principal, operation), operation).toBe(role !== 'anonymous')
      for (const operation of adminOperations)
        expect(can(principal, operation), operation).toBe(role === 'administrator')
      for (const operation of auditOperations)
        expect(can(principal, operation), operation).toBe(role === 'administrator')
      for (const operation of maintainOperations)
        expect(can(principal, operation), operation).toBe(['administrator', 'owner'].includes(role))
      expect(can(principal, 'unregistered.operation')).toBe(false)
    },
  )
  it('refuses the dev adapter itself in production', () => {
    expect(() => createDevSignIn([], 'production')).toThrow(/refused/)
  })
})
