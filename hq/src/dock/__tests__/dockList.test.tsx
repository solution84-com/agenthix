// @vitest-environment jsdom
/**
 * The Conversations view (polish round 1, g2-future z1–z6): every conversation newest first, unread bold with its count
 * (which never reorders them); a place selector showing one place's by home; a search view scoped to the place, widened
 * on asking; a place with none offering a new one there. The rail's count is the conversations with something unread.
 * The list keeps its place and search while another view shows.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ threadMounts: 0, calls: [] as string[], fail: new Set<string>() }))
vi.mock('../useConversationInbox', async () => (await import('./dockFakes')).inboxModule)
vi.mock('../useMarkShownRead', async () => (await import('./dockFakes')).markModule)
vi.mock('../RailYou', () => ({ RailYou: () => null }))
vi.mock('../../shared/layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null }))
vi.mock('../../shared/components/AppSidebar', () => ({ AppSidebar: () => <nav data-testid="sidebar" /> }))
vi.mock('../../shared/layouts/MobileHeader', () => ({ MobileHeader: () => null }))
vi.mock('../../shared/layouts/ShellPanelHost', () => ({ ShellPanelHost: () => null }))
vi.mock('../../shared/layouts/ShellNotices', () => ({ ShellNotices: () => null }))
vi.mock('../../shared/layouts/VoiceBar', () => ({ VoiceBar: () => null }))
vi.mock('../../shared/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../useDockWidth', () => ({ useDockWidth: () => 'wide' }))
vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: ({ name }: { name: string }) => <span data-testid="avatar">{name}</span> }))
vi.mock('../../conversations/components/ConversationThread', () => ({
  ConversationThread: ({ conversationId }: { conversationId: string }) => {
    const [instance] = React.useState(() => ++h.threadMounts)
    return <div data-testid="thread" data-id={conversationId} data-instance={instance} />
  },
}))
vi.mock('../../conversations/components/NewConversationBox', () => ({
  NewConversationBox: ({ home, projectId }: { home: string; projectId?: string }) => <div data-testid="new-box" data-home={home} data-project={projectId ?? ''} />,
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => {
  const getConversation = async () => null
  const getProjects = async () => []
  const getPins = async () => []
  const getPanelList = async () => null
  const getProjectByKey = async () => null
  const projects = [
    { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true, personalOwnerId: null },
    { id: 'p2', key: 'FIN', name: 'Finance', isMember: true, personalOwnerId: null },
    { id: 'p3', key: 'HAR', name: 'Harbour', isMember: true, personalOwnerId: null },
    { id: 'p4', key: 'OPEN', name: 'Not mine', isMember: false, personalOwnerId: null },
  ]
  const act = (name: string) => async ({ conversationId }: { conversationId: string }) => {
    h.calls.push(`${name} ${conversationId}`)
    if (h.fail.has(conversationId)) throw new Error('HQ did not answer.')
  }
  return {
    useAction: (fn: unknown) => fn,
    archiveConversation: act('archive'), markConversationRead: act('read'), reopenConversation: act('unarchive'),
    getFeatures: 'getFeatures', getDemoInfo: 'getDemoInfo', getProject: 'getProject', getTask: 'getTask',
    getConversationAgentChoices: 'getConversationAgentChoices', getStartDefaults: 'getStartDefaults',
    getConversation, getProjects, getPins, getPanelList, getProjectByKey,
    useQuery: (fn: unknown, args: Record<string, string> | undefined, opts?: { enabled?: boolean }) => {
      if (opts?.enabled === false) return { data: undefined }
      if (fn === getConversation) return { data: { id: args!.conversationId, home: 'PERSON', projectId: null, taskId: null, title: `Talk ${args!.conversationId}` } }
      if (fn === getProjects) return { data: projects }
      if (fn === getPins) return { data: [{ kind: 'PROJECT', itemId: 'p1' }] }
      if (fn === getPanelList) return { data: { recent: [{ id: 'p2' }] } }
      return { data: undefined }
    },
  }
})

import { renderDataRouter } from './dockHarness'
import { pressRail, railItem } from './dockPanelHelpers'
import { resetFake, row, setArchived, setInbox } from './dockFakes'

const list = () => screen.getByTestId('dock-conversations')
const rows = () => within(list()).queryAllByTestId('inbox-row').map((r) => r.getAttribute('data-id'))
const chooseFrom = (name: string) => {
  fireEvent.click(within(list()).getByRole('button', { name: /choose a place/ }))
  fireEvent.click(within(screen.getByTestId('dock-place-picker')).getByRole('button', { name }))
}
const agent = (id: string, name: string) => ({ id, name, handle: id, avatarUrl: null }) as unknown as NonNullable<ReturnType<typeof row>['agent']>
const juniper = agent('juniper', 'Juniper'), kernel = agent('kernel', 'Kernel'), scout = agent('scout', 'Scout')
const menu = () => within(list()).getByRole('button', { name: /^Conversations menu/ })
const openMenu = () => fireEvent.click(menu())
const item = (name: RegExp) => within(screen.getByRole('menu', { name: 'Conversations menu' })).getByRole('menuitem', { name })
const agx = { kind: 'project' as const, id: 'p1', key: 'AGX', name: 'Agenthix' }
const fin = { kind: 'project' as const, id: 'p2', key: 'FIN', name: 'Finance' }

beforeEach(() => {
  localStorage.clear()
  resetFake()
  h.threadMounts = 0
  h.calls = []
  h.fail = new Set()
  setInbox([
    row('c1', { title: 'Roadmap for 0.3', place: agx, lastMessageAt: '2026-12-17T10:20:00Z', unread: 1, agent: juniper }),
    row('c2', { title: 'Books: GST question', place: fin, lastMessageAt: '2026-12-17T08:40:00Z', needsYou: 1, agent: kernel }),
    row('c3', { title: 'Logo ideas', lastMessageAt: '2026-12-16T09:00:00Z', unread: 2, agent: kernel, members: { others: [{ kind: 'agent', id: 'scout', name: 'Scout', avatarUrl: null }], more: 0 } }),
    row('c4', { title: 'GST registration', place: fin, lastMessageAt: '2026-12-12T09:00:00Z', workedIn: ['p1'], agent: scout }),
  ])
})
afterEach(cleanup)

describe('the Conversations view', () => {
  it('counts the conversations with something unread on the rail, and nothing that only needs the person @SC-2525', () => {
    renderDataRouter('/projects')
    expect(railItem('Conversations').getAttribute('aria-label')).toBe('Conversations, 2 unread')
    expect(within(railItem('Conversations')).getByTestId('dock-waiting').textContent).toBe('2')
  })

  it('lists every conversation newest first, unread marked with its count and never a ! @SC-2528', () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    expect(rows()).toEqual(['c1', 'c2', 'c3', 'c4'])
    expect(within(list()).queryAllByTestId('needs-mark')).toHaveLength(0)
    expect(within(list()).getAllByTestId('unread-count').map((c) => c.textContent)).toEqual(['1', '2'])
    expect(within(list()).getByRole('button', { name: /choose a place/ }).textContent).toContain('All conversations')
  })

  it('choosing a row opens it in Chat, the page staying @SC-2528', async () => {
    const { here } = renderDataRouter('/projects')
    pressRail('Conversations')
    fireEvent.click(within(list()).getAllByTestId('inbox-row')[1])
    await waitFor(() => expect(here()).toBe('/projects?c=c2'))
    expect(screen.getByTestId('dock').dataset.view).toBe('chat')
    expect(screen.getByTestId('projects-page')).toBeTruthy()
  })

  it('the place selector offers All, Your space, the pinned and recent projects, then all of them; one place lists what is homed there @SC-2528', () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    fireEvent.click(within(list()).getByRole('button', { name: /choose a place/ }))
    const picker = screen.getByTestId('dock-place-picker')
    expect(within(picker).getByRole('region', { name: 'Pinned' }).textContent).toContain('Agenthix')
    expect(within(picker).getByRole('region', { name: 'Recent' }).textContent).toContain('Finance')
    fireEvent.click(within(picker).getByRole('button', { name: 'All projects…' }))
    const all = within(screen.getByTestId('dock-place-picker')).getByRole('region', { name: 'All projects' })
    expect(within(all).getAllByRole('button').map((b) => b.textContent?.slice(1))).toEqual(['Agenthix', 'Finance', 'Harbour'])
    fireEvent.click(within(screen.getByTestId('dock-place-picker')).getByRole('button', { name: /^Agenthix/ }))
    // Homed in Agenthix only: c4 only worked there.
    expect(rows()).toEqual(['c1'])
    chooseFrom('Your space')
    expect(rows()).toEqual(['c3'])
  })

  it('a place with none says so and offers a new conversation there (z6) @SC-2528', () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    fireEvent.click(within(list()).getByRole('button', { name: /choose a place/ }))
    fireEvent.change(within(screen.getByTestId('dock-place-picker')).getByPlaceholderText('Find a project…'), { target: { value: 'har' } })
    fireEvent.click(within(screen.getByTestId('dock-place-picker')).getByRole('button', { name: 'Harbour' }))
    expect(within(list()).getByText('No conversations in Harbour yet.')).toBeTruthy()
    fireEvent.click(within(list()).getByRole('button', { name: 'New conversation here' }))
    expect(screen.getByTestId('dock').dataset.view).toBe('new')
    expect(screen.getByTestId('dock-draft')).toBeTruthy()
  })

  it('search is scoped to the place, can be widened, and ← or Esc goes back to the list as it was (z4, z5) @SC-2529', () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    chooseFrom('Finance')
    expect(rows()).toEqual(['c2', 'c4'])
    fireEvent.click(within(list()).getByRole('button', { name: 'Search conversations' }))
    const box = within(list()).getByRole('searchbox', { name: 'Search conversations' })
    expect(document.activeElement).toBe(box)
    fireEvent.change(box, { target: { value: 'gst' } })
    expect(within(list()).getByTestId('search-scope').textContent).toContain('In Finance')
    expect(rows()).toEqual(['c2', 'c4'])
    fireEvent.change(box, { target: { value: 'o' } })
    expect(rows()).toEqual(['c2', 'c4'])
    fireEvent.click(within(list()).getByRole('button', { name: 'Search all conversations instead' }))
    expect(rows()).toEqual(['c1', 'c2', 'c3', 'c4'])
    fireEvent.keyDown(within(list()).getByRole('searchbox'), { key: 'Escape' })
    expect(within(list()).queryByRole('searchbox')).toBeNull()
    expect(rows()).toEqual(['c2', 'c4'])
    // The panel is still shown: Esc only left the search.
    expect(screen.getByTestId('dock').dataset.position).toBe('docked')
  })

  it('keeps its place and search while Chat shows, and its place for the next visit @SC-2528', () => {
    renderDataRouter('/projects?c=c1')
    pressRail('Conversations')
    chooseFrom('Finance')
    fireEvent.click(within(list()).getByRole('button', { name: 'Search conversations' }))
    fireEvent.change(within(list()).getByRole('searchbox'), { target: { value: 'books' } })
    pressRail('Chat')
    pressRail('Conversations')
    expect((within(list()).getByRole('searchbox') as HTMLInputElement).value).toBe('books')
    expect(rows()).toEqual(['c2'])
    cleanup()
    renderDataRouter('/projects')
    pressRail('Conversations')
    expect(within(list()).getByRole('button', { name: /choose a place/ }).textContent).toContain('Finance')
  })
})

describe('the place kept on this browser @SC-2528', () => {
  it('is never named once HQ no longer lists it to the person: the list shows All', async () => {
    localStorage.setItem('dock-list-place', JSON.stringify({ kind: 'project', id: 'gone', key: 'OLD', name: 'Old project' }))
    renderDataRouter('/projects')
    pressRail('Conversations')
    await waitFor(() => expect(within(list()).getByRole('button', { name: /choose a place/ }).textContent).toContain('All conversations'))
    expect(screen.queryByText('Old project')).toBeNull()
    expect(JSON.parse(localStorage.getItem('dock-list-place')!)).toEqual({ kind: 'all' })
  })
})

describe('one bar (g2-agents-2 q1) @SC-2526', () => {
  it('is Place ▾, ⌕, ⤢ and ⋯, with no heading of its own', () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    const bar = within(list()).getByTestId('dock-header')
    expect(within(bar).queryByRole('heading')).toBeNull()
    expect(within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Showing All conversations: choose a place', 'Search conversations', 'Maximise', 'Conversations menu',
    ])
  })
})

describe('the list’s ⋯ (g2-menus m1)', () => {
  it('holds Agents and Archived conversations with their counts, then Select and Mark all as read @SC-2530', () => {
    setArchived([row('a1', { title: 'Old onboarding test', agent: juniper })])
    renderDataRouter('/projects')
    pressRail('Conversations')
    openMenu()
    const groups = Array.from(screen.getByRole('menu', { name: 'Conversations menu' }).querySelectorAll('[role="group"]'))
      .map((g) => Array.from(g.querySelectorAll('[role="menuitem"]')).map((i) => i.getAttribute('aria-label') ?? i.textContent))
    expect(groups).toEqual([['Agents, All', 'Archived conversations, 1'], ['Select conversations', 'Mark all as read, 2']])
  })

  it('agents: several ticked show the conversations any of them is in; a quiet line and a dot say so, Show all clears; remembered @SC-2530', () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    openMenu()
    fireEvent.click(item(/^Agents/))
    const page = screen.getByTestId('agents-page')
    expect(within(page).getAllByRole('menuitemcheckbox').map((b) => b.textContent)).toEqual(['Kernel2', 'Scout2', 'Juniper1'])
    fireEvent.click(within(page).getByRole('menuitemcheckbox', { name: /Juniper/ }))
    fireEvent.click(within(page).getByRole('menuitemcheckbox', { name: /Scout/ }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(rows()).toEqual(['c1', 'c3', 'c4'])
    expect(within(list()).getByTestId('agents-line').textContent).toBe('With Juniper and Scout · Show all')
    expect(within(list()).getByTestId('agents-dot')).toBeTruthy()
    cleanup()
    renderDataRouter('/projects')
    pressRail('Conversations')
    expect(rows()).toEqual(['c1', 'c3', 'c4'])
    fireEvent.click(within(list()).getByRole('button', { name: 'Show all' }))
    expect(rows()).toEqual(['c1', 'c2', 'c3', 'c4'])
    expect(within(list()).queryByTestId('agents-line')).toBeNull()
  })

  it('Archived is a view of its own, scoped to the place, ← or Esc back to the list as it was; Select there unarchives @SC-2531', async () => {
    setArchived([row('a1', { title: 'Old onboarding test', place: fin }), row('a2', { title: 'Try the voice bar' })])
    renderDataRouter('/projects')
    pressRail('Conversations')
    chooseFrom('Finance')
    openMenu()
    fireEvent.click(item(/^Archived conversations/))
    expect(list().dataset.mode).toBe('archived')
    expect(within(list()).getByTestId('dock-header').textContent).toContain('Archived · Finance')
    expect(rows()).toEqual(['a1'])
    openMenu()
    fireEvent.click(item(/^Select conversations/))
    fireEvent.click(within(list()).getAllByTestId('inbox-row')[0])
    fireEvent.click(within(list()).getByRole('button', { name: 'Unarchive' }))
    await waitFor(() => expect(h.calls).toEqual(['unarchive a1']))
    fireEvent.keyDown(list(), { key: 'Escape' })
    expect(list().dataset.mode).toBe('list')
    expect(rows()).toEqual(['c2', 'c4'])
  })

  it('Select ticks rows instead of opening them; Mark read and Archive act on the ticked; Archive offers Undo @SC-2532', async () => {
    const { here } = renderDataRouter('/projects')
    pressRail('Conversations')
    openMenu()
    fireEvent.click(item(/^Select conversations/))
    const rowsNow = () => within(list()).getAllByTestId('inbox-row')
    fireEvent.click(rowsNow()[0])
    fireEvent.click(rowsNow()[2])
    expect(here()).toBe('/projects')
    expect(within(list()).getByTestId('choosing-bar').textContent).toContain('2 selected')
    fireEvent.click(within(list()).getByRole('button', { name: 'Archive' }))
    await waitFor(() => expect(h.calls).toEqual(['archive c1', 'archive c3']))
    expect(within(list()).queryByTestId('choosing-bar')).toBeNull()
    expect(within(list()).getByTestId('undo-line').textContent).toContain('2 archived')
    fireEvent.click(within(list()).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(h.calls).toEqual(['archive c1', 'archive c3', 'unarchive c1', 'unarchive c3']))
  })

  it('a failure says how many and why, the others done, the failed ones still ticked @SC-2532', async () => {
    h.fail.add('c3')
    renderDataRouter('/projects')
    pressRail('Conversations')
    openMenu()
    fireEvent.click(item(/^Select conversations/))
    fireEvent.click(within(list()).getAllByTestId('inbox-row')[0])
    fireEvent.click(within(list()).getAllByTestId('inbox-row')[2])
    fireEvent.click(within(list()).getByRole('button', { name: 'Mark read' }))
    await waitFor(() => expect(screen.getByText(/1 of 2 could not be changed/)).toBeTruthy())
    expect(within(list()).getByTestId('choosing-bar').textContent).toContain('1 selected')
    fireEvent.keyDown(list(), { key: 'Escape' })
    expect(within(list()).queryByTestId('choosing-bar')).toBeNull()
  })

  it('Mark all as read marks the unread ones shown @SC-2530', async () => {
    renderDataRouter('/projects')
    pressRail('Conversations')
    openMenu()
    fireEvent.click(item(/^Mark all as read/))
    await waitFor(() => expect(h.calls.sort()).toEqual(['read c1', 'read c3']))
  })
})
