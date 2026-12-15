/**
 * The lead's knowledge tools (agent knowledge spec, part 3): the five, with the reach built from the turn — the
 * conversation's own place, the person whose turn it is, the agent and the conversation — and the change tools only
 * for a turn that answers a person, as remember is.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  findUnique: vi.fn(), actingPerson: vi.fn(), search: vi.fn(async () => 'text'),
  conversation: vi.fn(async (): Promise<unknown> => null), placeRows: vi.fn(async (): Promise<unknown[]> => []),
}))
vi.mock('wasp/server', () => ({
  prisma: {
    project: { findUnique: h.findUnique },
    conversation: { findUnique: h.conversation },
    conversationPlace: { findMany: h.placeRows, deleteMany: vi.fn() },
    user: { findUnique: async () => ({ deactivatedAt: null }) },
  },
}))
vi.mock('../../../projects/membership', async importOriginal => ({ ...(await importOriginal<object>()), projectStanding: async () => 'works' }))
// The places the conversation's records came from: none here; the rows a person added before are `placeRows`.
vi.mock('../../members/reading', async importOriginal => ({
  ...(await importOriginal<object>()), placesUsedIn: async () => ({ places: new Set<string>(), channels: new Map() }),
}))
vi.mock('../../../server/controlplane/runPerson', () => ({ actingPerson: h.actingPerson }))
// The wired tools ask which part the turn answers in; here nothing is cut.
vi.mock('../../members/parts', async importOriginal => {
  const real = await importOriginal<typeof import('../../members/parts')>()
  return { ...real, partFilterOf: async () => real.WHOLE }
})
vi.mock('../../../knowledge', () => {
  const answer = async () => 'text'
  return { searchKnowledge: h.search, readKnowledge: answer, writeKnowledge: answer, editKnowledge: answer, deleteKnowledge: answer }
})

import type { KnowledgeReach } from '../../../knowledge'
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'
import { ControlPlaneError } from '../../../server/controlplane/types'
import { conversationTools } from '../../work/registry'
import { createLeadKnowledgeTools, knowledgeTools, type LeadKnowledgeDeps } from '../leadKnowledgeTools'

const signal = new AbortController().signal
const NAMES = ['search_knowledge', 'read_knowledge', 'write_knowledge', 'edit_knowledge', 'delete_knowledge']
const CHANGES = ['write_knowledge', 'edit_knowledge', 'delete_knowledge']

function setup() {
  const reach: KnowledgeReach = { places: [], userId: 'u1', mayChange: true, callerKey: 'conv-1' }
  const deps = {
    search: vi.fn(async (_r: KnowledgeReach, _p: unknown) => 'website-rebuild:processes/release.md:14: Staging deploys go out after the checks pass.'),
    read: vi.fn(async () => '1\tline'),
    write: vi.fn(async () => 'Done.'),
    edit: vi.fn(async (_r: KnowledgeReach, _p: unknown) => 'Done. Version 7.'),
    delete: vi.fn(async () => 'Done.'),
    reachOf: vi.fn(async () => reach),
    levelNames: vi.fn(async () => new Map([['website-rebuild', 'Website rebuild'], ['org', 'Organisation']])),
  } satisfies LeadKnowledgeDeps
  const tools = Object.fromEntries(createLeadKnowledgeTools(deps).map(t => [t.name, t]))
  return { deps, tools, reach }
}

beforeEach(() => {
  vi.clearAllMocks()
  h.actingPerson.mockResolvedValue({ userId: 'u1', role: 'MEMBER' })
  h.conversation.mockResolvedValue(null)
  h.placeRows.mockResolvedValue([])
})

describe('which turns are offered which tools @SC-1410', () => {
  it('are the five, among the lead\'s own tools', () => {
    expect(knowledgeTools.map(t => t.name)).toEqual(NAMES)
    for (const name of NAMES) expect(conversationTools().filter(t => t.name === name)).toHaveLength(1)
  })

  it('a turn answering a person is offered all five', async () => {
    const { tools } = setup()
    for (const name of NAMES) expect(await tools[name]!.offered(turnCapability())).toBe(true)
  })

  it('a turn answering no one is offered search and read, and no change tool', async () => {
    const { tools } = setup()
    const reader = turnCapability({ actingUserId: null, readerUserId: 'u1' })
    expect(await tools.search_knowledge!.offered(reader)).toBe(true)
    expect(await tools.read_knowledge!.offered(reader)).toBe(true)
    for (const name of CHANGES) expect(await tools[name]!.offered(reader)).toBe(false)
  })

  it('a report turn and an expired one are offered none', async () => {
    const { tools } = setup()
    for (const capability of [turnCapability({ trigger: 'REPORT' }), turnCapability({ expiresAt: Date.now() - 1 })]) {
      for (const name of NAMES) expect(await tools[name]!.offered(capability)).toBe(false)
    }
  })

  it("a tool the agent's place never allows is not offered", async () => {
    const { tools } = setup()
    const capability = turnCapability({ permissions: { bypassed: true, allowedTools: [], allowedBashPatterns: [], neverTools: ['write_knowledge'] } })
    expect(await tools.write_knowledge!.offered(capability)).toBe(false)
    expect(await tools.edit_knowledge!.offered(capability)).toBe(true)
  })

  it('describe each as the registry does, like its native tool', async () => {
    const { tools } = setup()
    expect(await tools.search_knowledge!.describe(turnCapability())).toMatch(/^Works like Grep/)
    expect(await tools.edit_knowledge!.describe(turnCapability())).toMatch(/^Works like Edit/)
  })
})

describe('running them', () => {
  it("passes the turn's reach and the call's input, and answers the service's text @SC-1410", async () => {
    const { tools, deps, reach } = setup()
    const input = { pattern: 'staging.*(approv|sign.?off)', '-n': true }
    const outcome = await tools.search_knowledge!.run(turnCapability(), input, { signal })
    expect(deps.reachOf).toHaveBeenCalledWith(turnCapability({ expiresAt: expect.any(Number) as unknown as number }), 'search_knowledge')
    expect(deps.search).toHaveBeenCalledWith({ ...reach, onStep: expect.any(Function) }, input)
    expect(outcome).toEqual({ status: 'done', operationId: 'turn-1', result: 'website-rebuild:processes/release.md:14: Staging deploys go out after the checks pass.', sourcePlaces: [] })
  })

  it('labels what it gave with every place its reach holds, the organisation being none (adr-0206)', async () => {
    const { tools, deps } = setup()
    deps.reachOf.mockResolvedValueOnce({
      places: [
        { level: 'website-rebuild', owner: { ownerType: 'project', ownerId: 'p1' } },
        { level: 'personal', owner: { ownerType: 'user', ownerId: 'u1' } },
        { level: 'org', owner: { ownerType: 'org', ownerId: 'org' } },
      ],
      userId: 'u1', mayChange: true, callerKey: 'conv-1',
    })
    const outcome = await tools.search_knowledge!.run(turnCapability(), { pattern: 'staging' }, { signal })
    expect(outcome).toMatchObject({ status: 'done', sourcePlaces: ['person:u1', 'project:p1'] })
  })

  it("carries what a change did for the work step, apart from the model's text @SC-1414", async () => {
    const { tools, deps } = setup()
    const change = {
      kind: 'knowledge_change' as const, level: 'website-rebuild', owner: { ownerType: 'project' as const, ownerId: 'p1' },
      page: 'processes/release.md', title: 'Release', change: 'edited' as const, versionId: 'v2', previousVersionId: 'k2', summary: 'Now says "x"',
    }
    deps.edit.mockImplementationOnce(async (r: KnowledgeReach) => {
      r.onStep?.(change)
      return 'Done. Version 7.'
    })
    const outcome = await tools.edit_knowledge!.run(turnCapability(), { page: 'website-rebuild:processes/release.md', old_string: 'a', new_string: 'x' }, { signal })
    expect(outcome).toEqual({ status: 'done', operationId: 'turn-1', result: 'Done. Version 7.', knowledge: change, sourcePlaces: [] })
  })

  it("names a search's levels as the person knows them, keeping a level it cannot name as it is @SC-1414", async () => {
    const { tools, deps } = setup()
    deps.search.mockImplementationOnce(async (r: KnowledgeReach) => {
      r.onStep?.({ kind: 'knowledge_search', levels: ['website-rebuild', 'org', 'shop'], names: ['website-rebuild', 'org', 'shop'] })
      return 'hits'
    })
    const outcome = await tools.search_knowledge!.run(turnCapability(), { pattern: 'release' }, { signal })
    expect(outcome).toMatchObject({ knowledge: { kind: 'knowledge_search', levels: ['website-rebuild', 'org', 'shop'], names: ['Website rebuild', 'Organisation', 'shop'] } })
  })

  it('a change from a turn answering no one is refused before the service is asked @SC-1410', async () => {
    const { tools, deps } = setup()
    const outcome = await tools.edit_knowledge!.run(turnCapability({ actingUserId: null, readerUserId: 'u1' }), { page: 'org:a.md' }, { signal })
    expect(outcome).toEqual({ status: 'refused', reason: 'edit_knowledge changes knowledge, and this reply acts for no one' })
    expect(deps.edit).not.toHaveBeenCalled()
  })

  it("a refusal of the rules is said in its own words; any other failure plainly, never its detail @SC-1410", async () => {
    const { tools, deps } = setup()
    deps.reachOf.mockRejectedValueOnce(new ControlPlaneError('forbidden', 'The person this run is for is no longer in the organisation'))
    expect(await tools.read_knowledge!.run(turnCapability(), { page: 'org:a.md' }, { signal }))
      .toEqual({ status: 'refused', reason: 'The person this run is for is no longer in the organisation' })
    deps.read.mockRejectedValueOnce(new Error('ECONNREFUSED 10.0.0.4:4101 /srv/knowledge'))
    expect(await tools.read_knowledge!.run(turnCapability(), { page: 'org:a.md' }, { signal }))
      .toEqual({ status: 'refused', reason: 'read_knowledge failed' })
  })
})

describe("the turn's reach, as wired @SC-1410", () => {
  const reachFor = async (overrides: Parameters<typeof turnCapability>[0]) => {
    const tool = knowledgeTools.find(t => t.name === 'search_knowledge')!
    await tool.run(turnCapability(overrides), { pattern: 'x' }, { signal })
    return (h.search.mock.calls.at(-1) as unknown[] | undefined)?.[0] as KnowledgeReach | undefined
  }

  it("a conversation in the person's own space reaches their space, keyed by the conversation", async () => {
    expect(await reachFor({})).toEqual({
      places: [{ level: 'personal', owner: { ownerType: 'user', ownerId: 'u1' } }],
      userId: 'u1', agent: { agentId: 'agent-1', conversationId: 'conv-1' }, mayChange: true, callerKey: 'conv-1',
      onStep: expect.any(Function),
    })
  })

  it("a project's conversation reaches that project, under its slug, and nothing else", async () => {
    h.findUnique.mockResolvedValue({ id: 'p1', slug: 'shop', key: 'SHP', personalOwnerId: null, personalSpace: false })
    const reach = await reachFor({ home: 'PROJECT', projectId: 'p1' })
    expect(reach?.places).toEqual([{ level: 'shop', owner: { ownerType: 'project', ownerId: 'p1' } }])
    expect(h.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'p1' } }))
  })

  it('a turn answering no one reads as its reader, and may not change', async () => {
    h.actingPerson.mockResolvedValue({ userId: 'u2', role: 'MEMBER' })
    const reach = await reachFor({ actingUserId: null, readerUserId: 'u2' })
    expect(reach).toMatchObject({ userId: 'u2', mayChange: false, places: [{ level: 'personal', owner: { ownerType: 'user', ownerId: 'u2' } }] })
  })

  it('a conversation reaches the places its person added before, after its own', async () => {
    h.conversation.mockResolvedValue({ id: 'conv-1', home: 'PERSON', projectId: null, openedById: 'u1' })
    h.placeRows.mockResolvedValue([{ id: 'r1', placeKind: 'PROJECT', projectId: 'p1', userId: null, addedById: 'u1', addedAt: new Date() }])
    h.findUnique.mockResolvedValue({ id: 'p1', slug: 'shop', key: 'SHP', personalOwnerId: null, personalSpace: false })
    const reach = await reachFor({})
    expect(reach?.places).toEqual([
      { level: 'personal', owner: { ownerType: 'user', ownerId: 'u1' } },
      { level: 'shop', owner: { ownerType: 'project', ownerId: 'p1' } },
    ])
  })

  it("a task's thread with no project and no one reaches no place", async () => {
    const reach = await reachFor({ home: 'TASK', taskId: 'task-1', actingUserId: null, readerUserId: null })
    expect(reach?.places).toEqual([])
  })
})

describe('a turn\'s reach, cut to the part it answers in (security rule 4)', async () => {
  const { partFilterFrom, WHOLE } = await import('../../members/parts')
  const { reachInPart } = await import('../leadKnowledgeTools')
  const STOREFRONT = 'project:storefront'
  const PAYMENTS = 'project:payments'
  const access = new Map([['sam', new Set([STOREFRONT, PAYMENTS, 'person:sam'])], ['mia', new Set([STOREFRONT, 'person:mia'])]])
  const main = partFilterFrom(null, access, async () => access)
  const samOnly = new Map([['sam', access.get('sam')!]])
  const paymentsChannel = partFilterFrom('ch-pay', samOnly, async () => samOnly)
  const reach: KnowledgeReach = {
    userId: 'sam', mayChange: true, callerKey: 'conv-1',
    places: [
      { level: 'storefront', owner: { ownerType: 'project', ownerId: 'storefront' } },
      { level: 'payments', owner: { ownerType: 'project', ownerId: 'payments' } },
      { level: 'personal', owner: { ownerType: 'user', ownerId: 'sam' } },
    ],
  }
  const levels = (r: KnowledgeReach) => r.places.map(p => p.level)

  it('keeps, in the main conversation, only the places every member can access', async () => {
    expect(levels(await reachInPart(reach, main))).toEqual(['storefront'])
  })

  it('keeps, in a place\'s channel, what its readers can all access', async () => {
    expect(levels(await reachInPart(reach, paymentsChannel))).toEqual(['storefront', 'payments', 'personal'])
  })

  it('is the whole reach where nothing is cut', async () => {
    expect(await reachInPart(reach, WHOLE)).toBe(reach)
  })

  it('searches, and names as its source, only the cut reach: a main-conversation search is every reader\'s', async () => {
    const { deps, tools } = setup()
    deps.reachOf.mockResolvedValue(reach)
    const outcome = await createLeadKnowledgeTools({ ...deps, partOf: async () => main })
      .find(t => t.name === 'search_knowledge')!.run(turnCapability({ actingUserId: 'sam' }), { query: 'refunds' }, { signal })
    expect(levels(deps.search.mock.calls[0]![0])).toEqual(['storefront'])
    expect(outcome).toMatchObject({ status: 'done', sourcePlaces: [STOREFRONT] })
    // Without a part, as before: the whole reach, named whole.
    const whole = await tools.search_knowledge!.run(turnCapability({ actingUserId: 'sam' }), { query: 'refunds' }, { signal })
    expect(whole).toMatchObject({ sourcePlaces: ['person:sam', PAYMENTS, STOREFRONT] })
  })
})
