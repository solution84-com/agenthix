// @vitest-environment jsdom
/**
 * The right rail (polish round 1, f2–f8): New and *Talk about* start a new conversation in the New view, in the place
 * the canvas is on (the draft itself is `dockDraft.test.tsx`); a tap on the lit item hides the panel, ⌘J toggling; ⤢
 * maximises Chat or the list with its own address — never a remount. The list is `dockList.test.tsx`, what is
 * remembered `dockRemembers.test.tsx`.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useNavigate } from 'react-router'

type View = { id: string; home: string; projectId: string | null; taskId: string | null; title: string | null; status: string; activeTurnId?: string | null; agent: { id: string; name: string; avatarUrl: null } }
type Activity = { working: boolean; needYou: number }
const h = vi.hoisted(() => ({
  threadMounts: 0,
  boxMounts: 0,
  views: {} as Record<string, View>,
  activity: {} as Record<string, Activity>,
  intervals: [] as unknown[],
  listed: [] as { args: Record<string, unknown> }[],
}))
vi.mock('../../conversations/hooks/useProjectConversations', async () => (await import('./dockFakes')).projectConversationsModule)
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
vi.mock('../../conversations/components/ConversationThread', async () => {
  const { PanelMenu } = await import('./dockPanelHelpers')
  return {
  // Stands in for the thread: its instance and unsent text, and what it reports of the work under way in it.
  ConversationThread: ({ conversationId, onActivity }: { conversationId: string; onActivity?: (a: Activity) => void }) => {
    const [instance] = React.useState(() => ++h.threadMounts)
    const [replying, setReplying] = React.useState(false)
    const reported = h.activity[conversationId] ?? { working: false, needYou: 0 }
    const working = reported.working || replying
    React.useEffect(() => { onActivity?.({ working, needYou: reported.needYou }) }, [onActivity, working, reported.needYou])
    return (
      <div data-testid="thread" data-id={conversationId} data-instance={instance}>
        <textarea aria-label="Message" defaultValue="" /><PanelMenu />
        <button onClick={() => setReplying(true)}>a reply starts</button>
      </div>
    )
  },
} })
vi.mock('../../conversations/components/NewConversationBox', () => ({
  // Stands in for the box: the place it was given, the agent it starts with (so the draft shows *Where*), and what it
  // does once a conversation is started.
  NewConversationBox: ({ home, projectId, basePath, onAgentChange, onStarted }: {
    home: string; projectId?: string; basePath: string; onAgentChange?: (agent: { id: string; name: string } | null) => void; onStarted?: () => void
  }) => {
    const [instance] = React.useState(() => ++h.boxMounts)
    const navigate = useNavigate()
    React.useEffect(() => { onAgentChange?.({ id: 'a-Kernel', name: 'Kernel' }) }, [onAgentChange])
    return (
      <div data-testid="new-box" data-home={home} data-project={projectId ?? ''} data-base={basePath} data-instance={instance}>
        <button onClick={() => { navigate(`${basePath}/t/c9`); onStarted?.() }}>send it</button>
      </div>
    )
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => {
  const getConversation = async () => null
  const getProject = async () => null
  const getTask = async () => null
  const getProjectByKey = async () => null
  const getProjects = async () => []
  const getConversations = async () => []
  const getConversationActivity = async () => ({ operations: [] })
  const getPins = async () => []
  const getConversationAgentChoices = async () => []
  const projects: Record<string, { id: string; key: string; name: string; personalOwnerId: string | null }> = {
    AGX: { id: 'p1', key: 'AGX', name: 'Agenthix', personalOwnerId: null },
    WEB: { id: 'p2', key: 'WEB', name: 'Website', personalOwnerId: null },
  }
  return {
    useAction: (fn: unknown) => fn, archiveConversation: async () => undefined, markConversationRead: async () => undefined, reopenConversation: async () => undefined,
  getFeatures: 'getFeatures',
    getDemoInfo: 'getDemoInfo',
    getConversation, getProject, getTask, getProjectByKey, getProjects, getConversations, getConversationActivity,
    getPins, getConversationAgentChoices, getStartDefaults: 'getStartDefaults',
    getLastWrittenConversation: async () => null,
    useQuery: (fn: unknown, args: Record<string, string> | undefined, opts?: { enabled?: boolean; refetchInterval?: unknown }) => {
      if (opts?.enabled === false) return { data: undefined }
      if (fn === getConversation) { h.intervals.push(opts?.refetchInterval); return { data: h.views[args!.conversationId] } }
      if (fn === getProject && args?.projectId === 'p1') return { data: { key: 'AGX', name: 'Agenthix', personalOwnerId: null } }
      if (fn === getProjectByKey) return { data: projects[args!.key] }
      if (fn === getProjects) return { data: [...Object.values(projects).map((p) => ({ ...p, isMember: true })), { id: 'p3', key: 'OPEN', name: 'Not mine', personalOwnerId: null, isMember: false }] }
      if (fn === getConversations) {
        h.listed.push({ args: args! })
        const projectId = (args as { projectId?: string }).projectId
        return { data: projectId === 'p1'
          ? [{ id: 'c2', title: 'Release checklist', lastMessageAt: '2026-10-18T10:00:00Z' }, { id: 'c5', title: 'Image signing', lastMessageAt: '2026-10-18T11:00:00Z' }]
          : [{ id: 'c1', title: 'Plan my week', lastMessageAt: '2026-10-17T10:00:00Z' }] }
      }
      return { data: undefined }
    },
  }
})

import { renderDataRouter } from './dockHarness'
import { state, toggle, isOpen, overThePage, besideThePage, pressRail, railItem } from './dockPanelHelpers'
import { resetFake, row, setInbox } from './dockFakes'

const go = (name: string) => fireEvent.click(screen.getByRole('link', { name }))
const dock = () => screen.getByTestId('dock')
const press = (name: string | RegExp) => fireEvent.click(within(dock()).getByRole('button', { name }))
const box = () => screen.getByTestId('new-box')
/** The place the draft starts in: *Where*, as its list marks it (opened when it is not). */
const selectedPlace = () => {
  const where = screen.getByTestId('draft-where')
  if (where.getAttribute('aria-expanded') !== 'true') fireEvent.click(where)
  return screen.getByRole('option', { selected: true }).textContent
}
const view = (id: string, home: string, more: Partial<View> = {}): View =>
  ({ id, home, projectId: null, taskId: null, title: `Talk ${id}`, status: 'ACTIVE', agent: { id: 'k', name: 'Kernel', avatarUrl: null }, ...more })

beforeEach(() => {
  localStorage.clear()
  resetFake()
  h.threadMounts = 0
  h.boxMounts = 0
  h.activity = {}
  h.intervals = []
  h.listed = []
  h.views = { c1: view('c1', 'PERSON'), c2: view('c2', 'PROJECT', { projectId: 'p1' }), c5: view('c5', 'PROJECT', { projectId: 'p1' }), c9: view('c9', 'PROJECT', { projectId: 'p1' }) }
})
afterEach(cleanup)

describe('New on the right rail', () => {
  it('New starts one in the project the canvas is on, the open one kept in Chat; sending makes it the conversation in Chat @SC-1035', async () => {
    const { here } = renderDataRouter('/projects/AGX?c=c1')
    pressRail('New conversation')
    expect(dock().dataset.view).toBe('new')
    expect(within(screen.getByTestId('dock-draft')).getByTestId('new-box').dataset).toMatchObject({ home: 'PROJECT', project: 'p1', base: '/projects/AGX' })
    expect(screen.getByTestId('thread').closest('.hidden')).not.toBeNull()
    expect(selectedPlace()).toContain('Agenthix')
    // Chat is not shown, so the address names no conversation.
    await waitFor(() => expect(here()).toBe('/projects/AGX'))

    fireEvent.click(screen.getByText('send it'))
    await waitFor(() => expect(here()).toBe('/projects/AGX?c=c9'))
    expect(screen.getByTestId('thread').getAttribute('data-id')).toBe('c9')
    expect(dock().dataset.view).toBe('chat')
    expect(screen.getByText('Project page')).toBeTruthy()
    expect(screen.queryByTestId('dock-draft')).toBeNull()
  })

  it('the draft waits, a dot on New, while Chat shows; Esc never discards it, Discard ends it @SC-1035', async () => {
    const { here } = renderDataRouter('/projects/AGX?c=c1')
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'half a thought' } })
    pressRail('New conversation')
    const draftBox = box().dataset.instance
    expect(screen.queryByTestId('draft-dot')).toBeNull()
    pressRail('Chat')
    await waitFor(() => expect(here()).toBe('/projects/AGX?c=c1'))
    expect(screen.getByTestId('draft-dot')).toBeTruthy()
    expect(railItem('New conversation').getAttribute('aria-label')).toBe('New conversation, a draft waits')
    pressRail('New conversation')
    expect(box().dataset.instance).toBe(draftBox)
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.getByTestId('dock-draft')).toBeTruthy()
    fireEvent.click(within(screen.getByTestId('dock-draft')).getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(here()).toBe('/projects/AGX?c=c1'))
    expect(screen.queryByTestId('dock-draft')).toBeNull()
    expect(screen.queryByTestId('draft-dot')).toBeNull()
    expect(h.threadMounts).toBe(1)
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('half a thought')
  })

  it('takes a task’s project as the place, and your space anywhere outside a project @SC-1035', () => {
    renderDataRouter('/tasks/AGX-41?c=c1')
    pressRail('New conversation')
    expect(box().dataset).toMatchObject({ home: 'PROJECT', project: 'p1' })
    cleanup()
    renderDataRouter('/tasks?c=c1')
    pressRail('New conversation')
    expect(box().dataset).toMatchObject({ home: 'PERSON', project: '', base: '/chat' })
    expect(selectedPlace()).toContain('Your space')
  })

  it('*Talk about <place>* in the screen bar starts one about that place, the canvas staying @SC-1024 @SC-1035', async () => {
    const { here } = renderDataRouter('/projects/AGX?c=c1')
    fireEvent.click(screen.getByRole('button', { name: 'Talk about Agenthix' }))
    expect(box().dataset).toMatchObject({ home: 'PROJECT', project: 'p1' })
    await waitFor(() => expect(here()).toBe('/projects/AGX'))
    expect(screen.getByText('Project page')).toBeTruthy()
  })

  it('from the panel hidden, New opens it on the draft; Discard with nothing open hides it again @SC-1035', async () => {
    renderDataRouter('/tasks')
    expect(dock().dataset.position).toBe('collapsed')
    pressRail('New conversation')
    expect(dock().dataset.position).toBe('docked')
    fireEvent.click(within(screen.getByTestId('dock-draft')).getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(dock().dataset.position).toBe('collapsed'))
  })

  it('the rail is you, then Chat, Conversations and New, then the glances; one view lit at a time @SC-2536 @SC-2525', () => {
    renderDataRouter('/tasks?c=c1')
    const bar = screen.getByRole('navigation', { name: 'You and your conversations' })
    expect(within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Chat', 'Conversations', 'New conversation'])
    expect(railItem('Chat').getAttribute('aria-pressed')).toBe('true')
    pressRail('Conversations')
    expect(railItem('Chat').getAttribute('aria-pressed')).toBe('false')
    expect(railItem('Conversations').getAttribute('aria-pressed')).toBe('true')
    expect(dock().dataset.view).toBe('list')
  })
})

describe('shown, hidden and maximised', () => {
  it('tapping the lit item hides the panel; another item shows its view, never remounting the thread @SC-1033', () => {
    renderDataRouter('/projects?c=c1')
    expect(isOpen()).toBe(true)
    expect(railItem('Chat').className).toContain('bg-selected')
    toggle()
    expect(dock().dataset.position).toBe('collapsed')
    expect(railItem('Chat').getAttribute('aria-pressed')).toBe('false')
    pressRail('Conversations')
    expect(dock().dataset.position).toBe('docked')
    expect(dock().dataset.view).toBe('list')
    pressRail('Conversations')
    expect(dock().dataset.position).toBe('collapsed')
    toggle()
    expect(dock().dataset.view).toBe('chat')
    expect(h.threadMounts).toBe(1)
  })

  it('hidden leaves only the rail, the thread kept mounted with its unsent text @SC-1033', () => {
    renderDataRouter('/tasks?c=c1')
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'half a thought' } })
    state('Minimised (⌘J)')
    expect(screen.getByTestId('thread').closest('.hidden')).not.toBeNull()
    expect(screen.getByRole('navigation', { name: 'You and your conversations' })).toBeTruthy()
    expect(dock().className).toContain('w-14')
    state('Beside the page')
    expect(h.threadMounts).toBe(1)
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('half a thought')
  })

  it('⤢ makes Chat the page with its own address and breadcrumb; Back puts it beside the page it came from @SC-1032', async () => {
    const { router, here } = renderDataRouter('/projects?c=c1')
    overThePage()
    await waitFor(() => expect(here()).toBe('/projects?c=c1&full=chat'))
    expect(dock().dataset.position).toBe('expanded')
    expect(screen.getByTestId('shell-screen').className.split(' ')).toContain('hidden')
    expect(screen.getByTestId('sidebar')).toBeTruthy()
    expect(within(screen.getByTestId('dock-maximised-bar')).getByRole('navigation', { name: 'Breadcrumb' }).textContent).toBe('Chat/Talk c1')
    await act(() => router.navigate(-1))
    await waitFor(() => expect(here()).toBe('/projects?c=c1'))
    expect(dock().dataset.position).toBe('docked')
    expect(screen.getByTestId('shell-screen').className.split(' ')).not.toContain('hidden')
    expect(h.threadMounts).toBe(1)
  })

  it('⤡ restores it; any navigation drops it back beside the page too @SC-1032', async () => {
    const { here } = renderDataRouter('/projects?c=c1')
    state('Over the page')
    await waitFor(() => expect(here()).toBe('/projects?c=c1&full=chat'))
    besideThePage()
    await waitFor(() => expect(here()).toBe('/projects?c=c1'))
    expect(dock().dataset.position).toBe('docked')
    state('Over the page')
    await waitFor(() => expect(dock().dataset.position).toBe('expanded'))
    go('to tasks')
    await waitFor(() => expect(here()).toBe('/tasks?c=c1'))
    expect(dock().dataset.position).toBe('docked')
    expect(h.threadMounts).toBe(1)
  })

  it('⤢ in Conversations makes the list the page, with its own address; Back puts it beside the page @SC-1032', async () => {
    const { router, here } = renderDataRouter('/projects')
    pressRail('Conversations')
    fireEvent.click(within(screen.getByTestId('dock-conversations')).getByRole('button', { name: 'Maximise' }))
    await waitFor(() => expect(here()).toBe('/projects?full=list'))
    expect(screen.getByTestId('dock-maximised-bar').textContent).toBe('Conversations')
    await act(() => router.navigate(-1))
    await waitFor(() => expect(dock().dataset.position).toBe('docked'))
    expect(dock().dataset.view).toBe('list')
  })

  it('a row picked in the maximised list opens Chat maximised; Back returns to the list, ⤡ puts it beside the page @SC-1032', async () => {
    setInbox([row('c1'), row('c2')])
    const { router, here } = renderDataRouter('/projects')
    pressRail('Conversations')
    fireEvent.click(within(screen.getByTestId('dock-conversations')).getByRole('button', { name: 'Maximise' }))
    await waitFor(() => expect(here()).toBe('/projects?full=list'))
    fireEvent.click(within(screen.getByTestId('dock-conversations')).getAllByTestId('inbox-row')[1])
    await waitFor(() => expect(here()).toBe('/projects?full=chat&c=c2'))
    expect(dock().dataset.view).toBe('chat')
    expect(dock().dataset.position).toBe('expanded')
    await act(() => router.navigate(-1))
    await waitFor(() => expect(dock().dataset.view).toBe('list'))
    expect(dock().dataset.position).toBe('expanded')
    fireEvent.click(within(screen.getByTestId('dock-conversations')).getAllByTestId('inbox-row')[1])
    await waitFor(() => expect(here()).toBe('/projects?full=chat&c=c2'))
    besideThePage()
    await waitFor(() => expect(here()).toBe('/projects?c=c2'))
    expect(dock().dataset.position).toBe('docked')
    expect(screen.getByTestId('shell-screen').className.split(' ')).not.toContain('hidden')
  })

  it('the lit rail item while maximised hides the panel and gives the page back @SC-1032', async () => {
    const { here } = renderDataRouter('/projects?c=c1')
    state('Over the page')
    await waitFor(() => expect(here()).toBe('/projects?c=c1&full=chat'))
    pressRail('Chat')
    await waitFor(() => expect(here()).toBe('/projects'))
    expect(dock().dataset.position).toBe('collapsed')
    expect(screen.getByTestId('shell-screen').className.split(' ')).not.toContain('hidden')
  })

  it('⌘J hides it and brings back the last view, never remounting the thread @SC-1033', () => {
    renderDataRouter('/tasks?c=c1')
    const key = () => act(() => { fireEvent.keyDown(window, { key: 'j', metaKey: true }) })
    pressRail('Conversations')
    key()
    expect(dock().dataset.position).toBe('collapsed')
    key()
    expect(dock().dataset.position).toBe('docked')
    expect(dock().dataset.view).toBe('list')
    pressRail('Chat')
    fireEvent.keyDown(window, { key: 'j', ctrlKey: true })
    expect(dock().dataset.position).toBe('collapsed')
    expect(h.threadMounts).toBe(1)
    expect(screen.getByTestId('thread').getAttribute('data-instance')).toBe('1')
  })

  it('stays hidden when the canvas moves, and opening a conversation from a list shows it in Chat @SC-1033', async () => {
    const { here } = renderDataRouter('/projects?c=c2')
    state('Minimised (⌘J)')
    await waitFor(() => expect(here()).toBe('/projects'))
    go('to tasks')
    await waitFor(() => expect(here()).toBe('/tasks'))
    expect(dock().dataset.position).toBe('collapsed')
    go('open c1')
    await waitFor(() => expect(here()).toBe('/tasks?c=c1'))
    expect(dock().dataset.position).toBe('docked')
    expect(dock().dataset.view).toBe('chat')
  })
})
