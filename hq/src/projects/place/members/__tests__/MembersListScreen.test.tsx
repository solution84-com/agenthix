// @vitest-environment jsdom
/**
 * A project's Members as one list: people, agents and teams in one row shape, each role saying where it comes from;
 * filters, a team row narrowing the list, greyed changes on someone a team brings, and one Add members dialog.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

// Where ui has its own copy of lucide-react, the icons ui renders here are stubbed by that path, so no second React
// renders. Where ui shares hq's copy, as on CI and in the image, the path is hq's, and every other icon stays real.
const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/agents')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), Search: icon, ChevronDown: icon, Loader2: icon, Plus: icon, Bot: icon, Check: icon, X: icon, ChevronRight: icon }
})

const idle = { state: 'idle', lead: null, needsYouCount: 0, runningCount: 0, next: null }
const studio = { id: 't1', name: 'Studio', role: 'MEMBER' }
const at = new Date('2026-11-01')
const person = (id: string, name: string, extra: object = {}) => ({
  kind: 'person', id, name, handle: name.toLowerCase().split(' ')[0], avatarUrl: null, role: 'MEMBER', ownRole: 'MEMBER', teams: [],
  isLead: false, isMe: false, addedAt: at, lastActiveAt: null, now: idle, ...extra,
})
const state = vi.hoisted(() => ({ manage: true, level: 'PRIVATE', onlyAdminId: null as string | null, orgRole: 'MEMBER', more: [] as object[], agents: 2, lastArgs: {} as Record<string, unknown>, actions: {} as Record<string, ReturnType<typeof vi.fn>> }))

function memberList() {
  const rows = [
    person('u1', 'Dana Fox', { ownRole: null, teams: [studio] }),
    person('u2', 'Priya Nair', { role: 'ADMIN', ownRole: 'ADMIN', teams: [studio], isLead: true }),
    person('u3', 'Sam Okafor', { role: 'ADMIN', ownRole: 'ADMIN', isMe: true }),
    ...state.more,
    ...(state.agents ? [
      { kind: 'agent', id: 'a1', name: 'Writer', handle: 'writer', description: 'Drafts and edits copy', avatarUrl: null, isDefault: true, direct: false, teams: [studio], addedAt: at, lastActiveAt: null, now: idle },
      { kind: 'agent', id: 'a2', name: 'Reviewer', handle: 'reviewer', description: null, avatarUrl: null, isDefault: false, direct: true, teams: [], addedAt: at, lastActiveAt: null, now: idle },
    ] : []),
    { kind: 'team', id: 't1', name: 'Studio', avatarUrl: null, role: 'MEMBER', peopleCount: 2, agentCount: 1, addedBy: 'Sam Okafor', addedAt: at, lastActiveAt: null },
  ]
  return {
    project: { id: 'p1', key: 'WEB', name: 'Website relaunch', accessLevel: state.level, personal: false },
    totals: { everyone: rows.length, people: 3, agents: state.agents, teams: 1 },
    counts: { everyone: rows.length, people: 3, agents: state.agents, teams: 1 },
    canManagePeople: state.manage, canAssignAgents: state.manage, canChangeSettings: state.manage, onlyAdminId: state.onlyAdminId, total: 60, rows,
  }
}

const results: Record<string, () => unknown> = {
  getProjectMemberList: memberList,
  getTeams: () => [{ id: 't2', name: 'Operations', people: [{ userId: 'u9', name: 'Lee Park', handle: 'lee', avatarUrl: null }, { userId: 'u8', name: 'Ola Berg', handle: 'ola', avatarUrl: null }], agents: [{ id: 'a9', name: 'Invoice checker', handle: 'ic', avatarUrl: null }] }],
  getProjectTeams: () => ({ teams: [], people: [], agents: [] }),
  getProjectPeople: () => ({ people: [{ person: { userId: 'u9' }, role: 'ADMIN' }] }),
  listPeopleForProject: () => [
    { person: { userId: 'u7', name: 'Kai Tanaka', handle: 'kai', avatarUrl: null, state: 'active' }, orgRole: 'MEMBER', projectCount: 2, isMember: false },
    { person: { userId: 'u1', name: 'Dana Fox', handle: 'dana', avatarUrl: null, state: 'active' }, orgRole: 'MEMBER', projectCount: 1, isMember: true },
  ],
  getAgents: () => [],
  getUserSettings: () => ({ role: state.orgRole }),
  getProjectSpaces: () => [{ id: 's1', key: 'commerce', name: 'Commerce', kind: 'TEAM', projectIds: ['p1'] }],
}

vi.mock('wasp/client/operations', () => ({
  useQuery: (query: string, args: Record<string, unknown>) => {
    if (query === 'getProjectMemberList') state.lastArgs = args
    return { data: results[query]?.(), isLoading: false, error: undefined, refetch: vi.fn() }
  },
  useAction: (action: string) => (state.actions[action] ??= vi.fn().mockResolvedValue({})),
  getProjectMemberList: 'getProjectMemberList', setProjectTeamRole: 'setProjectTeamRole', getTeams: 'getTeams',
  getProjectTeams: 'getProjectTeams', getProjectPeople: 'getProjectPeople', listPeopleForProject: 'listPeopleForProject',
  getAgents: 'getAgents', getUserSettings: 'getUserSettings', addProjectMember: 'addProjectMember', addAgentToProject: 'addAgentToProject', addTeamToProject: 'addTeamToProject',
  setProjectMemberRole: 'setProjectMemberRole', getProjectSpaces: 'getProjectSpaces', takeOverProject: 'takeOverProject',
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u3' } }) }))
vi.mock('../../../../people/AuthedPersonAvatar', () => ({ personAvatarOf: (p: { name: string }) => <span>{p.name.slice(0, 1)}</span> }))
vi.mock('../../../agents/avatarOf', () => ({ avatarOf: (a: { name: string }) => <span>{a.name.slice(0, 1)}</span> }))
vi.mock('../../../../shared/components/AuthedImg', () => ({ AuthedImg: () => null }))

import { MembersListScreen } from '../MembersListScreen'
import type { MembersScreen } from '../useMembersUrl'

const urlOf = (screenNow: MembersScreen = { kind: 'list', adding: null }) => ({
  screen: screenNow,
  toList: vi.fn(), toAdd: vi.fn(), toRemoveTeam: vi.fn(), toPerson: vi.fn(), toRemovePerson: vi.fn(), toAgent: vi.fn(), toRemoveAgent: vi.fn(),
})
const show = (url = urlOf()) => { render(<MemoryRouter><MembersListScreen projectId="p1" url={url} /></MemoryRouter>); return url }
const rowOf = (name: string) => screen.getByRole('button', { name: `Open ${name}` }).closest('li') as HTMLElement

beforeEach(() => { state.manage = true; state.agents = 2; state.level = 'PRIVATE'; state.onlyAdminId = null; state.orgRole = 'MEMBER'; state.more = []; state.actions = {}; vi.clearAllMocks() })
afterEach(cleanup)

describe('Members, one list', () => {
  it('heads the list with its people, agents and teams, and filters with counts', () => {
    show()
    expect(screen.getByText('3 people · 2 agents · 1 team')).toBeTruthy()
    expect(screen.getAllByRole('listitem').length).toBe(6)
    fireEvent.click(screen.getByRole('button', { name: 'Agents 2' }))
    expect(state.lastArgs).toMatchObject({ projectId: 'p1', filter: 'agents', sort: 'name' })
    fireEvent.click(screen.getByRole('button', { name: /Sort: Name/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Needs you first/ }))
    expect(state.lastArgs).toMatchObject({ sort: 'needs' })
  })

  it('says where each role comes from, and that agents are assigned', () => {
    show()
    expect(within(rowOf('Dana Fox')).getByText('through Studio')).toBeTruthy()
    expect(within(rowOf('Priya Nair')).getByText('direct member · also Member through Studio')).toBeTruthy()
    expect(within(rowOf('Sam Okafor')).getByText('direct member')).toBeTruthy()
    expect(within(rowOf('Writer')).getByText('Assigned')).toBeTruthy()
    expect(within(rowOf('Writer')).getByText('through Studio')).toBeTruthy()
    expect(within(rowOf('Writer')).getByText('Agent · default')).toBeTruthy()
    expect(screen.getByText('for its people')).toBeTruthy()
  })

  it('narrows the list to a team when its row is clicked, as a filter that clears', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Show who is in Studio' }))
    expect(state.lastArgs).toMatchObject({ teamId: 't1' })
    fireEvent.click(screen.getByRole('button', { name: 'Show everyone, not only Studio' }))
    expect(state.lastArgs.teamId).toBeUndefined()
  })

  it('pages with Show more', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: /Show more · 54 more/ }))
    expect(state.lastArgs).toMatchObject({ limit: 100 })
  })
})

describe('someone here only through a team', () => {
  it('offers Make … a direct member, and greys Change role and Remove with what to do instead', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'More about Dana Fox' }))
    const change = screen.getByRole('menuitem', { name: /Change role/ })
    expect(change).toHaveProperty('disabled', true)
    expect(change.getAttribute('title')).toBe("Dana is here through Studio as Member. Change the team's role, or take them out of the team.")
    expect(screen.getByRole('menuitem', { name: /Remove from this project/ })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('menuitem', { name: /Make Dana a direct member/ }))
    const dialog = screen.getByRole('dialog', { name: 'Make Dana Fox a direct member' })
    expect(within(dialog).getByRole('radio', { name: /Admin/ })).toHaveProperty('disabled', false)
    expect(within(dialog).getByRole('radio', { name: /Member/ })).toHaveProperty('disabled', true)
    expect(within(dialog).getByRole('radio', { name: /Viewer/ })).toHaveProperty('disabled', true)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Make direct member' }))
    expect(state.actions.addProjectMember).toHaveBeenCalledWith({ projectId: 'p1', userId: 'u1', role: 'ADMIN' })
  })

  it('lets someone here in their own right be changed and removed', () => {
    const url = show()
    fireEvent.click(screen.getByRole('button', { name: 'More about Priya Nair' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Remove from this project/ }))
    expect(url.toRemovePerson).toHaveBeenCalledWith('u2')
  })
})

describe('Add members', () => {
  it('is one filled button opening the dialog', () => {
    const url = show()
    fireEvent.click(screen.getByRole('button', { name: 'Add members' }))
    expect(url.toAdd).toHaveBeenCalledWith('people')
  })

  it('adds people with the role chosen at the top, and says who is already here', async () => {
    show(urlOf({ kind: 'list', adding: 'people' }))
    const dialog = screen.getByRole('dialog', { name: 'Add to Website relaunch' })
    expect(within(dialog).getByText('Already here')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Viewer/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Kai Tanaka' }))
    await waitFor(() => expect(state.actions.addProjectMember).toHaveBeenCalledWith({ projectId: 'p1', userId: 'u7', role: 'VIEWER' }))
  })

  it('adds a team in a step of its own: its people\'s role, who joins as what, and its agents assigned', async () => {
    show(urlOf({ kind: 'list', adding: 'teams' }))
    const dialog = screen.getByRole('dialog', { name: 'Add to Website relaunch' })
    expect(within(dialog).getAllByRole('tab').map(t => t.textContent)).toEqual(['People', 'Agents', 'Teams'])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Operations' }))
    const step = screen.getByTestId('add-team-step')
    const joins = within(step).getByRole('list', { name: 'Who joins' })
    expect(within(joins).getByText('Already an Admin here; keeps it, the higher role wins')).toBeTruthy()
    expect(within(joins).getByText('Assigned')).toBeTruthy()
    fireEvent.click(within(step).getByRole('radio', { name: /Viewer/ }))
    expect(within(step).getByText(/later joins here as Viewer/)).toBeTruthy()
    fireEvent.click(within(step).getByRole('button', { name: 'Add Operations' }))
    await waitFor(() => expect(state.actions.addTeamToProject).toHaveBeenCalledWith({ projectId: 'p1', teamId: 't2', role: 'VIEWER' }))
  })
})

const choose = (who: string, role: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${who}'s role here`) }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: role }))
}

describe('changing a role in its row', () => {
  beforeEach(() => { state.more = [person('u4', 'Grower Lane')] })

  it('raises someone at once', async () => {
    show()
    choose('Grower Lane', /^Admin/)
    await waitFor(() => expect(state.actions.setProjectMemberRole).toHaveBeenCalledWith({ projectId: 'p1', userId: 'u4', role: 'ADMIN' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('asks before taking the work away, saying what goes with it', async () => {
    show()
    choose('Grower Lane', /^Planner/)
    expect(state.actions.setProjectMemberRole).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Make Grower Lane a Planner?' })
    expect(dialog.textContent).toContain('They still plan its tasks, and lose its conversations, files and runs at once.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Make a Planner' }))
    await waitFor(() => expect(state.actions.setProjectMemberRole).toHaveBeenCalledWith({ projectId: 'p1', userId: 'u4', role: 'PLANNER' }))
  })

  it("asks the same of a team's people", async () => {
    show()
    choose('Studio', /^Viewer/)
    fireEvent.click(within(screen.getByRole('dialog', { name: "Make Studio's people Viewers?" })).getByRole('button', { name: 'Make them Viewers' }))
    await waitFor(() => expect(state.actions.setProjectTeamRole).toHaveBeenCalledWith({ projectId: 'p1', teamId: 't1', role: 'VIEWER' }))
  })

  it('says why a change was refused', async () => {
    show()
    state.actions.setProjectMemberRole.mockRejectedValueOnce(Object.assign(new Error('Nobody does that. Nothing was changed.'), { statusCode: 403 }))
    choose('Grower Lane', /^Admin/)
    expect((await screen.findByRole('dialog', { name: 'The role was not changed' })).textContent).toContain('Nobody does that.')
  })

  it("keeps the one admin's role and place, and says why", () => {
    state.onlyAdminId = 'u3'
    show()
    const role = screen.getByRole('button', { name: "Sam Okafor's role here: Admin" })
    expect(role).toHaveProperty('disabled', true)
    expect(role.getAttribute('title')).toMatch(/^A project keeps one admin/)
    fireEvent.click(screen.getByRole('button', { name: 'More about Sam Okafor' }))
    expect(screen.getByRole('menuitem', { name: 'Remove from this project' })).toHaveProperty('disabled', true)
  })

  it('never raises yourself: an organisation admin is offered taking the project over (adr-0232)', () => {
    state.more = [person('u5', 'Ola Berg', { isMe: true })]
    state.orgRole = 'ADMIN'
    show()
    fireEvent.click(screen.getByRole('button', { name: "Ola Berg's role here: Member" }))
    expect(screen.getAllByRole('menuitemradio').map(r => (r as HTMLButtonElement).disabled)).toEqual([false, false, false, true])
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'More about Ola Berg' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Take over administration/ }))
    expect(screen.getByRole('dialog', { name: 'Take over Website relaunch?' })).toBeTruthy()
  })
})

describe('the four roles @SC-2443', () => {
  const SAYS = [
    ['Viewer', 'Sees tasks and comments on them'],
    ['Planner', "Adds and changes tasks, but can't see the work"],
    ['Member', 'Plans and does the work, with agents'],
    ['Admin', 'Everything, and manages people and settings'],
  ]
  it('are the menu of a person\'s role and of a team\'s, each with what it allows', () => {
    state.more = [person('u4', 'Grower Lane')]
    show()
    for (const who of ['Grower Lane', 'Studio']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${who}'s role here`) }))
      const items = screen.getAllByRole('menuitemradio').map(i => i.textContent ?? '')
      expect(items).toHaveLength(4)
      SAYS.forEach(([role, says], i) => { expect(items[i]).toContain(role); expect(items[i]).toContain(says) })
      fireEvent.keyDown(document, { key: 'Escape' })
    }
  })

  it('start with Member chosen when people are added', () => {
    show(urlOf({ kind: 'list', adding: 'people' }))
    const dialog = screen.getByRole('dialog', { name: 'Add to Website relaunch' })
    const radios = within(dialog).getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map(r => r.checked)).toEqual([false, false, true, false])
  })
})

describe('everyone else who sees its tasks @SC-2443', () => {
  const last = () => screen.queryByTestId('member-everyone-else')
  it('is one row at the end, a Viewer, set in Settings, and in no count', () => {
    state.level = 'OPEN'
    show()
    expect(last()!.textContent).toBe('Everyone in the organisationSet in SettingsViewer')
    expect(last()!.nextElementSibling).toBeNull()
    expect(within(last()!).getByRole('link').getAttribute('href')).toBe('/projects/WEB?tool=settings')
    expect(screen.getByText('3 people · 2 agents · 1 team')).toBeTruthy()
  })
  it('names the space it is open to, and links nowhere for who may not change it', () => {
    state.level = 'SPACE'
    state.manage = false
    show()
    expect(last()!.textContent).toContain('Everyone in Commerce')
    expect(within(last()!).queryByRole('link')).toBeNull()
  })
  it('is not there when only its people see it, nor among agents or what a search finds', () => {
    show()
    expect(last()).toBeNull()
    cleanup()
    state.level = 'OPEN'
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Agents 2' }))
    expect(last()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Everyone 6' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search members' }), { target: { value: 'dana' } })
    expect(last()).toBeNull()
  })
})

describe('someone who may not manage', () => {
  it('sees no Add members and no ⋯', () => {
    state.manage = false
    show()
    expect(screen.queryByRole('button', { name: 'Add members' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^More about/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /role here/ })).toBeNull()
  })
})

describe('before any agent is assigned', () => {
  it('shows where the first will appear, with Assign an agent', () => {
    state.agents = 0
    const url = show()
    expect(screen.getByText('3 people · no agents · 1 team')).toBeTruthy()
    fireEvent.click(within(screen.getByTestId('no-agent-row')).getByRole('button', { name: 'Assign an agent' }))
    expect(url.toAdd).toHaveBeenCalledWith('agents')
  })
})
