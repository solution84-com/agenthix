// @vitest-environment jsdom
/**
 * A new conversation is a draft (spec §10; the chat panel board's f1, state 6): ＋ or *Talk about* floats it over the
 * open conversation, which is remembered; a tap outside, ✕ or Esc puts it back — the same mounted thread. With
 * nothing open the draft fills the panel, with Cancel. Its area is *With* (the agent), *Where* (the place, from its
 * list, the current one selected) and the box, focused; choosing a place hands it to a fresh box; sending turns the
 * draft into the conversation.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useNavigate } from 'react-router'

type View = { id: string; home: string; projectId: string | null; taskId: string | null; title: string | null; status: string; agent: { id: string; name: string; avatarUrl: null } }
const h = vi.hoisted(() => ({
  threadMounts: 0,
  boxMounts: 0,
  width: 'wide' as 'wide' | 'medium' | 'narrow',
  views: {} as Record<string, View>,
  // Whether the last written conversation has been read (as none): the dock then fills itself.
  lastRead: false,
  // The agents each place's box offers, by project id ('' for your space), its primary agent first.
  agents: { p1: ['Kernel', 'Coder'], p2: ['Writer'], p4: ['Analyst'], p5: ['Kernel'], p6: [], '': ['Kernel', 'Coder'] } as Record<string, string[]>,
}))
vi.mock('../../conversations/hooks/useProjectConversations', async () => (await import('./dockFakes')).projectConversationsModule)
vi.mock('../useConversationInbox', async () => (await import('./dockFakes')).inboxModule)
vi.mock('../useMarkShownRead', async () => (await import('./dockFakes')).markModule)
vi.mock('../pinnedPlaces', async (orig) => (await import('./dockFakes')).pinnedModule(await orig()))
vi.mock('../../shared/components/AppSidebar', () => ({ AppSidebar: () => <nav data-testid="sidebar" /> }))
vi.mock('../../shared/layouts/MobileHeader', () => ({ MobileHeader: () => null }))
vi.mock('../../shared/layouts/ShellPanelHost', () => ({ ShellPanelHost: () => null }))
vi.mock('../../shared/layouts/ShellNotices', () => ({ ShellNotices: () => null }))
vi.mock('../../shared/layouts/VoiceBar', () => ({ VoiceBar: () => null }))
vi.mock('../../shared/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../useDockWidth', () => ({ useDockWidth: () => h.width }))
vi.mock('../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => <i /> }))
vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: ({ name }: { name: string }) => <span data-testid="avatar">{name}</span> }))
vi.mock('../../conversations/components/ConversationThread', async () => {
  const { PanelMenu } = await import('./dockPanelHelpers')
  return {
  ConversationThread: ({ conversationId }: { conversationId: string }) => {
    const [instance] = React.useState(() => ++h.threadMounts)
    return (
      <div data-testid="thread" data-id={conversationId} data-instance={instance}>
        <textarea aria-label="Message" defaultValue="" /><PanelMenu />
      </div>
    )
  },
} })
vi.mock('../../conversations/components/NewConversationBox', () => ({
  // Stands in for the box: the place and agent it was given, its own focus and unsent text, its agent picker, which
  // reports the agent it starts with and each one picked, and what it does on sending.
  NewConversationBox: ({ home, projectId, basePath, autoFocus, askedFor = true, agentId, onAgentChange, people = [], peopleOnly = false }: {
    home: string; projectId?: string; basePath: string; autoFocus?: boolean; askedFor?: boolean; agentId?: string
    onAgentChange?: (agent: { id: string; name: string } | null) => void
    people?: string[]; peopleOnly?: boolean
  }) => {
    const [instance] = React.useState(() => ++h.boxMounts)
    const navigate = useNavigate()
    const choices = h.agents[projectId ?? ''].map((name) => ({ id: `a-${name}`, name }))
    const [picked, setPicked] = React.useState<string | null>(null)
    const current = choices.find((a) => a.id === (picked ?? agentId)) ?? choices[0] ?? null
    React.useEffect(() => { onAgentChange?.(current) }, [current?.id, onAgentChange])
    return (
      <div data-testid="new-box" data-home={home} data-project={projectId ?? ''} data-base={basePath} data-instance={instance} data-agent={current?.id ?? ''} data-people={people.join(',')} data-people-only={String(peopleOnly)} data-asked-for={String(askedFor)}>
        <textarea aria-label="New message" defaultValue="" autoFocus={autoFocus} />
        {choices.map((a) => <button key={a.id} onClick={() => setPicked(a.id)}>pick {a.name}</button>)}
        <button onClick={() => navigate(`${basePath}/t/c9`)}>send it</button>
      </div>
    )
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: undefined }) }))
vi.mock('wasp/client/operations', () => {
  const getConversation = async () => null
  const getProject = async () => null
  const getTask = async () => null
  const getProjectByKey = async () => null
  const getProjects = async () => []
  const getPins = async () => []
  const getConversations = async () => []
  const getConversationActivity = async () => ({ operations: [] })
  const getConversationAgentChoices = async () => []
  const getStartDefaults = async () => null
  const getOrgPeopleToChoose = async () => ({ people: [], more: false })
  const getLastWrittenConversation = async () => null
  const projects: Record<string, { id: string; key: string; name: string; personalOwnerId: string | null; myRole?: string; seesWork?: boolean }> = {
    AGX: { id: 'p1', key: 'AGX', name: 'Agenthix', personalOwnerId: null },
    WEB: { id: 'p2', key: 'WEB', name: 'Website relaunch', personalOwnerId: null },
    QRT: { id: 'p4', key: 'QRT', name: 'Quarterly report', personalOwnerId: null },
    CUS: { id: 'p5', key: 'CUS', name: 'Customer research', personalOwnerId: null },
    NOP: { id: 'p6', key: 'NOP', name: 'Quiet corner', personalOwnerId: null },
    // Its tasks alone are theirs (adr-0231): never a place to start a conversation in.
    PLN: { id: 'p7', key: 'PLN', name: 'Planned elsewhere', personalOwnerId: null, myRole: 'PLANNER', seesWork: false },
  }
  return {
  getFeatures: 'getFeatures',
    getDemoInfo: 'getDemoInfo',
    getConversation, getProject, getTask, getProjectByKey, getProjects, getPins, getConversations, getConversationActivity,
    getConversationAgentChoices, getStartDefaults, getOrgPeopleToChoose,
    getLastWrittenConversation,
    useQuery: (fn: unknown, args: Record<string, string> | undefined, opts?: { enabled?: boolean }) => {
      // Read for a signed-in person, whom this harness leaves out: `lastRead` stands for them.
      if (fn === getLastWrittenConversation) return { data: h.lastRead ? null : undefined }
      if (opts?.enabled === false) return { data: undefined }
      if (fn === getConversation) return { data: h.views[args!.conversationId] }
      if (fn === getConversationActivity) return { data: { operations: [] } }
      if (fn === getOrgPeopleToChoose) return { data: { people: [{ id: 'mia', name: 'Mia Kovac', avatarUrl: null }, { id: 'leo', name: 'Leo Brandt', avatarUrl: null }], more: false }, error: null }
      if (fn === getConversationAgentChoices) {
        return { data: h.agents[args?.projectId ?? ''].map((name) => ({ id: `a-${name}`, name, handle: name.toLowerCase(), avatarUrl: null, projects: [] })) }
      }
      if (fn === getProject && args?.projectId === 'p1') return { data: { key: 'AGX', name: 'Agenthix', personalOwnerId: null } }
      if (fn === getProjectByKey) return { data: projects[args!.key] }
      if (fn === getProjects) {
        return { data: [
          { id: 'pp', key: 'ME', name: 'Mine', personalOwnerId: 'u1', personalSpace: true, isMember: true },
          ...Object.values(projects).map((p) => ({ ...p, isMember: true })),
          { id: 'p3', key: 'OPEN', name: 'Not mine', personalOwnerId: null, isMember: false },
        ] }
      }
      if (fn === getPins) {
        return { data: [
          { id: 'pin1', kind: 'PROJECT', itemId: 'p2', name: 'Website relaunch', href: '/projects/WEB', avatarUrl: null },
          { id: 'pin2', kind: 'BOARD', itemId: 'b1', name: 'Roadmap board', href: '/projects/AGX/boards/b1', avatarUrl: null },
          { id: 'pin3', kind: 'PROJECT', itemId: 'p3', name: 'Not mine', href: '/projects/OPEN', avatarUrl: null },
        ] }
      }
      return { data: undefined }
    },
  }
})

import { renderDataRouter } from './dockHarness'
import { state } from './dockPanelHelpers'

const dock = () => screen.getByTestId('dock')
const press = (name: string | RegExp) => fireEvent.click(within(dock()).getByRole('button', { name }))
const layer = () => screen.getByRole('dialog', { name: 'New conversation' })
const closeLayer = () => fireEvent.click(within(layer()).getByRole('button', { name: 'Close' }))
const box = () => screen.getByTestId('new-box')
const thread = () => screen.getByTestId('thread')
const where = () => screen.getByTestId('draft-where')
/** Opens *Where*'s list of places, when it is not open. */
const places = () => {
  if (where().getAttribute('aria-expanded') !== 'true') fireEvent.click(where())
  return screen.getByRole('listbox', { name: 'Places' })
}
const withAgent = () => screen.getByTestId('draft-with').textContent
const search = () => { places(); return screen.getByRole('combobox', { name: 'Find a place' }) }
/** The list as read: group headings and place names, the selected one marked. */
const listed = () => Array.from(places().querySelectorAll('[data-group], [role="option"]')).map((el) =>
  el.getAttribute('role') === 'option'
    ? `${el.getAttribute('aria-selected') === 'true' ? '* ' : ''}${el.querySelector('[data-name]')?.textContent}`
    : `# ${el.textContent}`)
const view = (id: string, home: string, more: Partial<View> = {}): View =>
  ({ id, home, projectId: null, taskId: null, title: `Talk ${id}`, status: 'ACTIVE', agent: { id: 'k', name: 'Kernel', avatarUrl: null }, ...more })

beforeEach(() => {
  h.threadMounts = 0
  h.boxMounts = 0
  h.width = 'wide'
  h.lastRead = false
  h.views = { c1: view('c1', 'PERSON'), c9: view('c9', 'PROJECT', { projectId: 'p1' }) }
})
afterEach(cleanup)

describe('the draft and Cancel @SC-1035', () => {
  it('＋ opens the draft in the panel over the open conversation, with Cancel (mock-up 06); Cancel puts back the same mounted conversation with its unsent text', async () => {
    const { here } = renderDataRouter('/tasks?c=c1')
    const before = thread()
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'half a thought' } })
    press('New conversation')
    await waitFor(() => expect(here()).toBe('/tasks'))
    expect(screen.queryByRole('dialog', { name: 'New conversation' })).toBeNull()
    expect(within(screen.getByTestId('dock-draft')).getByTestId('new-box')).toBeTruthy()
    expect(thread().closest('.hidden')).not.toBeNull()
    const header = screen.getAllByTestId('dock-header').find(el => el.closest('[data-testid="dock-draft"]'))!
    expect(within(header).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel'])

    fireEvent.change(screen.getByLabelText('New message'), { target: { value: 'not sent' } })
    fireEvent.click(within(header).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(here()).toBe('/tasks?c=c1'))
    expect(screen.queryByTestId('new-box')).toBeNull()
    expect(thread()).toBe(before)
    expect(thread().closest('.hidden')).toBeNull()
    expect(h.threadMounts).toBe(1)
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('half a thought')

    press('New conversation')
    expect((screen.getByLabelText('New message') as HTMLTextAreaElement).value).toBe('')
  })

  it('with nothing open it fills the panel, with Cancel; Esc cancels and minimises the panel to its bar: it is never empty', async () => {
    renderDataRouter('/projects/AGX')
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(screen.getByTestId('dock-draft')).getByTestId('new-box')).toBeTruthy()
    expect(within(screen.getByTestId('dock-header')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cancel'])
    fireEvent.keyDown(screen.getByLabelText('New message'), { key: 'Escape' })
    expect(dock().dataset.position).toBe('collapsed')
    expect(screen.getByRole('navigation', { name: 'Chat' })).toBeTruthy()
  })

  it('filling itself with nothing open, its box is asked for by no press, so it never takes the caret from where the person is; Talk asks for one', async () => {
    h.lastRead = true
    renderDataRouter('/projects/AGX')
    await waitFor(() => expect(box().dataset.askedFor).toBe('false'))
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    expect(box().dataset.askedFor).toBe('true')
  })

  it('Talk again while the draft is already showing puts the caret back in its box, keeping the unsent text', () => {
    renderDataRouter('/projects/AGX')
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    const text = screen.getByLabelText('New message') as HTMLTextAreaElement
    fireEvent.change(text, { target: { value: 'half typed' } })
    ;(screen.getByRole('button', { name: 'Talk about Agenthix' })).focus()
    expect(document.activeElement).not.toBe(text)
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    expect(document.activeElement).toBe(screen.getByLabelText('New message'))
    expect((screen.getByLabelText('New message') as HTMLTextAreaElement).value).toBe('half typed')
  })

  it('puts back the position too: over the page, or minimised to the bar', () => {
    renderDataRouter('/projects/AGX?c=c1')
    const cancel = () => fireEvent.click(within(screen.getByTestId('dock-draft')).getByRole('button', { name: 'Cancel' }))
    state('Over the page')
    press('New conversation')
    cancel()
    expect(dock().dataset.position).toBe('expanded')
    state('Minimised (⌘J)')
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    // The draft is in the panel, which opens for it; Cancel minimises it again.
    expect(dock().dataset.position).toBe('docked')
    expect(within(screen.getByTestId('dock-draft')).getByTestId('new-box')).toBeTruthy()
    cancel()
    expect(dock().dataset.position).toBe('collapsed')
    expect(h.threadMounts).toBe(1)
  })

  it('Back from the draft returns to the conversation that was open, still mounted', async () => {
    const { router, here } = renderDataRouter('/tasks?c=c1')
    press('New conversation')
    await waitFor(() => expect(here()).toBe('/tasks'))
    await act(async () => { await router.navigate(-1) })
    await waitFor(() => expect(here()).toBe('/tasks?c=c1'))
    // The router's location changes before React draws it, so the page is waited for too.
    await waitFor(() => expect(screen.queryByTestId('new-box')).toBeNull())
    expect(thread().closest('.hidden')).toBeNull()
    expect(h.threadMounts).toBe(1)
  })
})

describe('With, Where and the list of places @SC-1036', () => {
  it('in a project: that project is selected with its explanation, then your space, pinned, all A–Z; the box has focus', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    expect(listed()).toEqual([
      "# You're here", '* Agenthix', 'Your space',
      '# Pinned', 'Website relaunch',
      '# All projects', 'Customer research', 'Quarterly report', 'Quiet corner',
    ])
    const explained = places().querySelectorAll('[data-explanation]')
    expect(Array.from(explained).map((e) => e.textContent))
      .toEqual(["A project. Works in its files, with its agents. Others in it can see it's running, not what's said."])
    expect(document.activeElement).toBe(screen.getByLabelText('New message'))
    expect(box().dataset).toMatchObject({ home: 'PROJECT', project: 'p1', base: '/projects/AGX' })
    expect(withAgent()).toContain('Kernel')
    expect(screen.getByTestId('draft-from').textContent).toBe('From Agenthix: work goes there unless you say otherwise.')
  })

  it('in a project whose tasks alone are theirs, it starts in their own space: nothing of its work is drawn there (adr-0231)', () => {
    renderDataRouter('/projects/PLN?c=c1')
    press('New conversation')
    expect(box().dataset).toMatchObject({ home: 'PERSON', base: '/chat' })
    expect(listed()).not.toContain('Planned elsewhere')
  })

  it('in a project with no agent to talk to, Where still shows, so another place can be chosen', () => {
    renderDataRouter('/projects/NOP?c=c1')
    press('New conversation')
    expect(screen.getByTestId('draft-with').textContent).toBe('Add')
    fireEvent.click(within(places()).getByRole('option', { name: /Your space/ }))
    expect(box().dataset).toMatchObject({ home: 'PERSON', base: '/chat' })
    expect(withAgent()).toContain('Kernel')
  })

  it('outside a project: your space is selected, with its own explanation and line', () => {
    renderDataRouter('/tasks?c=c1')
    press('New conversation')
    expect(listed()).toEqual([
      "# You're here", '* Your space',
      '# Pinned', 'Website relaunch',
      '# All projects', 'Agenthix', 'Customer research', 'Quarterly report', 'Quiet corner',
    ])
    expect(places().querySelector('[data-explanation]')?.textContent).toBe('Private to you. Works in your own files.')
    expect(withAgent()).toContain('Kernel')
    expect(screen.queryByTestId('draft-from')).toBeNull()
    expect(screen.getByTestId('draft-readers').textContent).toBe('Only you and Kernel can read it')
    expect(box().dataset).toMatchObject({ home: 'PERSON', base: '/chat' })
  })

  it('choosing another place hands it to a fresh box, and the explanation and line follow', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    fireEvent.click(within(places()).getByRole('option', { name: /Website relaunch/ }))
    expect(box().dataset).toMatchObject({ home: 'PROJECT', project: 'p2', base: '/projects/WEB', instance: '2' })
    expect(listed()).toContain('* Website relaunch')
    expect(listed()[1]).toBe('Agenthix')
    expect(within(places()).getByRole('option', { name: /Website relaunch/ }).querySelector('[data-explanation]')).not.toBeNull()
    expect(withAgent()).toContain('Writer')
    expect(screen.getByTestId('draft-from').textContent).toBe('From Website relaunch: work goes there unless you say otherwise.')
    fireEvent.click(within(places()).getByRole('option', { name: /Your space/ }))
    expect(box().dataset).toMatchObject({ home: 'PERSON', base: '/chat', instance: '3' })
  })

  it('*With* names the agent the box has, and picking another in *With* hands it to the box', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    expect(withAgent()).toContain('Kernel')
    fireEvent.click(within(screen.getByTestId('draft-with')).getByRole('button', { name: 'Add' }))
    fireEvent.click(within(screen.getByTestId('draft-with-picker')).getByRole('button', { name: /Coder/ }))
    expect(box().dataset).toMatchObject({ agent: 'a-Coder' })
    expect(withAgent()).toContain('Coder')
    // One agent: the one picked takes the other's place.
    expect(withAgent()).not.toContain('Kernel')
  })

  it('*With* adds people from the organisation, each with its ×, and they start in it', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    fireEvent.click(within(screen.getByTestId('draft-with')).getByRole('button', { name: 'Add' }))
    const picker = screen.getByTestId('draft-with-picker')
    expect(within(picker).getByRole('button', { name: /Mia Kovac/ }).textContent).toContain('Person')
    fireEvent.click(within(picker).getByRole('button', { name: /Mia Kovac/ }))
    expect(box().dataset).toMatchObject({ people: 'mia', peopleOnly: 'false' })
    expect(screen.getByTestId('draft-readers').textContent).toBe('Only you, Mia Kovac and Kernel can read it')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Mia Kovac' }))
    expect(box().dataset).toMatchObject({ people: '' })
  })

  it('with the agent removed and a person in *With*, it is people only: no Where, sent from your space', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Kernel' }))
    fireEvent.click(within(screen.getByTestId('draft-with')).getByRole('button', { name: 'Add' }))
    fireEvent.click(within(screen.getByTestId('draft-with-picker')).getByRole('button', { name: /Mia Kovac/ }))
    expect(box().dataset).toMatchObject({ people: 'mia', peopleOnly: 'true', base: '/chat' })
    expect(screen.queryByTestId('draft-where')).toBeNull()
    expect(screen.getByTestId('draft-readers').textContent).toBe('Only you and Mia Kovac can read it')
  })

  it('*Talk to <agent>* on an agent’s page starts one with that agent, in your space, the canvas staying @SC-1024', async () => {
    const { here } = renderDataRouter('/agents/coder?c=c1')
    fireEvent.click(screen.getByRole('button', { name: 'Talk to Coder' }))
    expect(box().dataset).toMatchObject({ home: 'PERSON', base: '/chat', agent: 'a-Coder' })
    expect(listed()).toContain('* Your space')
    expect(withAgent()).toContain('Coder')
    await waitFor(() => expect(here()).toBe('/agents/coder'))
    expect(screen.getByText('Agent page')).toBeTruthy()
  })

  it('searching filters without moving the selection, which stays in view; no match says so', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    fireEvent.change(search(), { target: { value: 'rep' } })
    expect(listed()).toEqual(['# Matches', 'Quarterly report', '# Selected', '* Agenthix'])
    expect(Array.from(places().querySelectorAll('mark')).map((m) => m.textContent)).toEqual(['rep'])
    expect(within(places()).getByRole('option', { name: /Agenthix/ }).textContent).toContain("you're here")
    expect(box().dataset).toMatchObject({ project: 'p1', instance: '1' })

    fireEvent.change(search(), { target: { value: 'agent' } })
    expect(listed()).toEqual(['# Matches', '* Agenthix'])

    fireEvent.change(search(), { target: { value: 'zzz' } })
    expect(screen.getByText("No place called 'zzz'. You can only start in places you're a member of.")).toBeTruthy()
    expect(listed()).toEqual(['# Selected', '* Agenthix'])
    expect(box().dataset).toMatchObject({ project: 'p1', instance: '1' })
  })

  it('arrow keys move through the list from search, and Enter chooses', () => {
    renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    fireEvent.change(search(), { target: { value: 'r' } })
    expect(listed().slice(0, 4)).toEqual(['# Matches', 'Your space', 'Website relaunch', 'Customer research'])
    fireEvent.keyDown(search(), { key: 'ArrowDown' })
    fireEvent.keyDown(search(), { key: 'ArrowDown' })
    fireEvent.keyDown(search(), { key: 'ArrowDown' })
    fireEvent.keyDown(search(), { key: 'ArrowUp' })
    expect(search().getAttribute('aria-activedescendant')).toBe(within(places()).getByRole('option', { name: /Website relaunch/ }).id)
    fireEvent.keyDown(search(), { key: 'Enter' })
    expect(box().dataset).toMatchObject({ project: 'p2' })
    expect((search() as HTMLInputElement).value).toBe('')
    expect(listed()).toContain('* Website relaunch')
  })
})

describe('sending @SC-1037', () => {
  it('turns the draft into the conversation in the panel, no place chip', async () => {
    const { here } = renderDataRouter('/projects/AGX?c=c1')
    press('New conversation')
    fireEvent.click(screen.getByText('send it'))
    await waitFor(() => expect(here()).toBe('/projects/AGX?c=c9'))
    expect(screen.queryByTestId('new-box')).toBeNull()
    expect(screen.queryByRole('listbox', { name: 'Places' })).toBeNull()
    expect(thread().dataset.id).toBe('c9')
    expect(screen.queryByTestId('dock-place-chip')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('on a phone @SC-1039', () => {
  it('the draft is a sheet over the conversation; closing it folds the chat away again, with nothing open too', () => {
    h.width = 'narrow'
    renderDataRouter('/projects/AGX?c=c1')
    press('Fold the chat away')
    expect(dock().className).toBe('hidden')
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    expect(dock().dataset.position).toBe('docked')
    expect(within(layer()).getByTestId('new-box')).toBeTruthy()
    closeLayer()
    expect(dock().dataset.position).toBe('collapsed')
    expect(h.threadMounts).toBe(1)
    cleanup()

    renderDataRouter('/projects/AGX')
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    press('Cancel')
    expect(dock().dataset.position).toBe('collapsed')
  })
})
