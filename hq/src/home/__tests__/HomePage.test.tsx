// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router'

const data = vi.hoisted(() => ({
  setup: { isAdmin: false, setupComplete: true } as { isAdmin: boolean; setupComplete: boolean },
  work: undefined as unknown,
  around: { aroundWhen: null } as { aroundWhen: string | null },
  agents: [{ id: 'k', name: 'Kernel', handle: 'kernel', avatarUrl: null }, { id: 'pm', name: 'Project manager', handle: 'pm', avatarUrl: null }, { id: 'rs', name: 'Research agent', handle: 'rs', avatarUrl: null }],
  workArgs: [] as unknown[],
  refetch: vi.fn(),
  dismissNotification: vi.fn(),
  runTask: vi.fn(),
  access: { canTalk: true, fix: null, isAdmin: false, added: { model: true, voice: true } } as { canTalk: boolean; fix: string | null; isAdmin: boolean; added: { model: boolean; voice: boolean } },
  start: vi.fn(),
  dock: null as null | { position: string },
  notifications: [] as unknown[],
  questions: [] as unknown[],
  question: undefined as unknown,
  questionError: null as unknown,
  projects: [{ id: 'p1', isMember: true, myRole: 'MEMBER' }] as unknown[] | undefined,
}))

vi.mock('wasp/client/operations', () => ({
  getDemoInfo: 'getDemoInfo',
  getSetupData: 'getSetupData',
  getMyWork: 'getMyWork',
  getWorkingWithYou: 'getWorkingWithYou',
  dismissNotification: 'dismissNotification',
  answerAgentJoinRequest: vi.fn(),
  getTaskSession: 'getTaskSession',
  getSessionPendingManifest: 'getSessionPendingManifest',
  runTask: 'runTask',
  updateTask: 'updateTask',
  setTaskOnBehalfOf: 'setTaskOnBehalfOf',
  dismissTaskRun: 'dismissTaskRun',
  getAgents: 'getAgents',
  getMyModelAccess: 'getMyModelAccess',
  getUserSettings: 'getUserSettings',
  getProjects: 'getProjects',
  getPledgeCard: 'getPledgeCard',
  getNotifications: 'getNotifications',
  getMyQuestions: 'getMyQuestions',
  getQuestion: 'getQuestion',
  answerQuestion: vi.fn(),
  dismissQuestion: vi.fn(),
  questionNotForMe: vi.fn(),
  reopenMyQuestion: vi.fn(),
  dismissPledge: 'dismissPledge',
  startConversation: 'startConversation',
  useAction: (fn: unknown) => (fn === 'startConversation' ? data.start : fn === 'dismissNotification' ? data.dismissNotification : fn === 'runTask' ? data.runTask : vi.fn()),
  useQuery: (query: string, args: unknown) => {
    if (query === 'getSetupData') return { data: data.setup }
    if (query === 'getMyWork') { data.workArgs.push(args); return { data: data.work, refetch: data.refetch } }
    if (query === 'getWorkingWithYou') return { data: data.around }
    if (query === 'getAgents') return { data: data.agents }
    if (query === 'getMyModelAccess') return { data: data.access }
    if (query === 'getUserSettings') return { data: { role: 'MEMBER' } }
    if (query === 'getNotifications') return { data: data.notifications, refetch: data.refetch }
    if (query === 'getMyQuestions') return { data: data.questions }
    if (query === 'getQuestion') return { data: data.question, error: data.questionError, refetch: vi.fn() }
    if (query === 'getProjects') return { data: data.projects }
    return { data: undefined }
  },
}))
// The message box has its own tests; here, only what Home hands it.
vi.mock('../../conversations/components/NewConversationBox', () => ({
  NewConversationBox: (p: { home: string; basePath: string; placeholder: string; autoFocus?: boolean }) => (
    <div data-testid="new-conversation-box" data-home={p.home} data-base={p.basePath} data-autofocus={String(!!p.autoFocus)}>{p.placeholder}</div>
  ),
}))
vi.mock('../../dock/DockContext', () => ({ useDock: () => data.dock }))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({ ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()), PlaceAvatar: () => null }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1', identities: { username: { id: 'Avery' } } } }) }))
vi.mock('../../shared/layouts/AppShell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => null }))
vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import type { WorkRow } from '../../projects/work/workTypes'
import type { MyWork } from '../myWork'
import { projectLine } from '../components/HomeProjects'
import { HomePage } from '../pages/HomePage'

function Where() {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}

function BackFromSetup() {
  const navigate = useNavigate()
  return <><span>the setup</span><button onClick={() => navigate(-1)}>Back</button></>
}

function renderHome(at = '/') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/" element={<><HomePage /><Where /></>} />
        <Route path="/setup" element={<span>the setup</span>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

const shop = { id: 'p1', key: 'SHOP', name: 'Shop' }, site = { id: 'p2', key: 'WEB', name: 'Website relaunch' }
const row = (key: string, title: string, more: Partial<WorkRow> = {}): WorkRow => ({
  id: key, key, title, project: shop, parentId: null, state: 'IN_PROGRESS', due: null, lateDays: 0, atRisk: null, owner: { you: true, userId: 'u1', name: 'Avery', avatarUrl: null }, agent: null, connected: null,
  doing: null, lastHeard: null, mine: true, whose: 'Sam', waitsFor: null, subtasks: null, quietDays: null, notInSprint: false, beneath: [], ...more,
})
const work = (more: Partial<MyWork> = {}): MyWork => ({
  now: { rows: [], more: 0 }, next: { rows: [], more: 0 }, counts: { running: 0, waiting: 0, late: 0, latestBy: 0, dueThisWeek: 0, dueToday: 0 }, needs: [], projects: [], moreProjects: 0, ...more,
})
const failed = { kind: 'failed' as const, task: { id: 't3', key: 'WEB-3', title: 'Write the report' }, project: site, mine: true, mayDismiss: true, whose: 'Avery', agent: null, since: new Date(), why: 'The export came back empty' }

const where = () => screen.getByTestId('where').textContent

beforeEach(() => {
  data.setup = { isAdmin: false, setupComplete: true }
  data.work = work()
  data.workArgs = []
  data.around = { aroundWhen: null }
  for (const f of [data.refetch, data.dismissNotification, data.runTask]) f.mockReset().mockResolvedValue(undefined)
  data.access = { canTalk: true, fix: null, isAdmin: false, added: { model: true, voice: true } }
  data.dock = { position: 'docked' }
  data.notifications = []
  data.questions = []
  data.question = undefined
  data.questionError = null
  data.start.mockReset().mockResolvedValue({ conversationId: 'c99', messageId: 'm1' })
})

describe('Home @SC-509', () => {
  it('greets the person and asks what they would like to work on', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^Good (morning|afternoon|evening), Avery$/)
  })

  it('has no box to write in at its top, and shows no list with nothing in it', () => {
    renderHome()
    expect(screen.getByRole('group', { name: 'At a glance' }).textContent).toBe('Need you0Nothing waits for youRunning now0No agent is at workLate0Everything’s on timeDue this week0Nothing more by Sunday')
    expect(within(screen.getByRole('group', { name: 'At a glance' })).queryAllByRole('button')).toEqual([])
    for (const name of ['Questions', 'Issues', 'Now', 'Next', 'Next milestones']) expect(screen.queryByRole('region', { name })).toBeNull()
    expect(screen.queryByTestId('new-conversation-box')).toBeNull()
  })

  it('floats the chat’s box at its foot while the chat is minimised, starting a conversation in Chat', () => {
    data.dock = { position: 'collapsed' }
    renderHome()
    const box = within(screen.getByTestId('floating-composer')).getByTestId('new-conversation-box')
    expect(box.textContent).toBe('Ask any agent…')
    expect(box.dataset).toMatchObject({ home: 'PERSON', base: '/chat', autofocus: 'false' })
  })

  it('shows no box of its own while the chat is beside the page or over it', () => {
    for (const position of ['docked', 'expanded']) {
      data.dock = { position }
      const view = renderHome()
      expect(screen.queryByTestId('floating-composer')).toBeNull()
      view.unmount()
    }
  })

  it('keeps the same page, in the same order, whatever the chat’s state', () => {
    const regions = () => screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    const states = ['collapsed', 'docked', 'expanded'].map((position) => {
      data.dock = { position }
      const view = renderHome()
      const seen = regions()
      view.unmount()
      return seen
    })
    expect(states[1]).toEqual(states[0])
    expect(states[2]).toEqual(states[0])
  })

  it('puts a request for an okay under Questions, and what stopped under Issues; what stops nothing stays in the bell', async () => {
    const notice = (id: string, type: string, title: string, more: object = {}) => ({ id, type, status: 'unread', title, detail: '', body: '', command: null, task: null, dismissible: false, actionUrl: '/x', actionLabel: null, createdAt: new Date(), ...more })
    data.work = work({ needs: [failed, { kind: 'asks', ask: 'approval', task: { id: 't4', key: 'WEB-4', title: 'Post the offers' }, project: site, mine: true, mayDismiss: false, whose: 'Avery', agent: null, since: new Date(), why: null }] })
    data.notifications = [
      // The same request, told once.
      notice('n1', 'tool_approval', 'Asks', { task: { key: 'WEB-4', title: 'Post the offers', agent: null } }),
      notice('n2', 'conversation_approval', 'Writer asks to send an email'),
      notice('n3', 'credential_health', 'The key of Claude expired', { actionLabel: 'Renew', actionUrl: '/keys' }),
      notice('n4', 'routine_failing', 'The morning report keeps failing', { dismissible: true }),
      notice('n5', 'secret_rotation', 'A secret is due for rotation'),
      notice('n6', 'task_done', 'Writer finished a task'),
    ]
    renderHome()
    const titles = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('listitem').map(li => li.querySelector('a, span span')!.textContent)
    expect(titles('Questions')).toEqual(['Post the offers', 'Writer asks to send an email'])
    expect(titles('Issues')).toEqual(['Write the report', 'The key of Claude expired', 'The morning report keeps failing'])
    expect(screen.getByRole('button', { name: /^Need you/ }).textContent).toBe('Need you5All hold up work')
    expect(screen.queryByText('A secret is due for rotation')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss: The morning report keeps failing' }))
    await waitFor(() => expect(data.refetch).toHaveBeenCalled())
    expect(data.dismissNotification).toHaveBeenCalledWith({ id: 'n4' })
    fireEvent.click(screen.getByRole('button', { name: 'Renew: The key of Claude expired' }))
    expect(where()).toBe('/keys')
  })

  it('lists what is in progress by project, three of each and then the rest, and what is next by its date', () => {
    data.work = work({
      now: { rows: [...[1, 2, 3, 4, 5].map(n => row(`SHOP-${n}`, `Shop ${n}`)), row('WEB-1', 'Redirects', { project: site })], more: 0 },
      next: { rows: [row('WEB-2', 'Late one', { project: site, state: 'TODO', due: '2020-01-01', lateDays: 4 })], more: 0 },
      counts: { running: 0, waiting: 0, late: 1, latestBy: 4, dueThisWeek: 0, dueToday: 0 },
    })
    renderHome()
    const now = within(screen.getByRole('region', { name: 'Now' })), next = within(screen.getByRole('region', { name: 'Next' }))
    expect(now.getAllByRole('heading').map(x => x.textContent)).toEqual(['Now', 'Shop', 'Website relaunch'])
    expect(now.getAllByRole('listitem')).toHaveLength(4)
    fireEvent.click(now.getByRole('button', { name: 'Show 2 more in Shop' }))
    expect(now.getAllByRole('listitem')).toHaveLength(6)
    expect(document.activeElement?.textContent).toContain('Shop 4')
    expect(next.getByRole('link').textContent).toBe('Late oneWebsite relaunch · You4 days late')
    expect(next.getByRole('link').getAttribute('href')).toBe('/tasks/WEB-2')
  })

  it('lists their projects with what is going on in each, and each one’s next milestone', () => {
    const p = { personalSpace: false, works: true, needsYou: 1, running: 2, late: 1, open: 9, milestone: null }
    data.work = work({ projects: [{ ...p, ...shop }, { ...p, ...site, milestone: { key: 'WEB-9', name: 'Launch', date: '2040-05-28', movedFrom: '2040-05-01', done: 1, total: 4 } }], moreProjects: 3 })
    renderHome()
    const projects = within(screen.getByRole('region', { name: 'Projects' }))
    expect(projects.getByRole('link', { name: /Shop/ }).textContent).toBe('Shop1 needs you · 2 running · 1 late')
    expect(projects.getByRole('link', { name: '3 more' }).getAttribute('href')).toBe('/projects')
    const launch = within(screen.getByRole('region', { name: 'Next milestones' })).getByRole('link')
    expect(launch.textContent).toMatch(/^LaunchWebsite relaunch · 28 May 2040 · in .* · was 1 May 20401 of 4 done$/)
    expect(launch.getAttribute('href')).toBe('/milestones/WEB-9')
  })

  it('says of a project with nothing going on how many are open', () => {
    expect(projectLine({ needsYou: 0, running: 0, late: 0, open: 6 })).toBe('6 open')
    expect(projectLine({ needsYou: 0, running: 0, late: 0, open: 0 })).toBe('No open tasks')
  })

  it('says when they are around, with a way to change it', () => {
    data.around = { aroundWhen: 'Usually 9 to 7.' }
    renderHome()
    expect(screen.getByText(/You’re around: Usually 9 to 7\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Change' }).getAttribute('href')).toBe('/settings/working-with-you')
    cleanup()
    data.around = { aroundWhen: null }
    renderHome()
    expect(screen.getByRole('link', { name: 'Say when you’re around' })).toBeTruthy()
  })

  it('asks the person their questions, and opens the one a notice names', () => {
    const question = {
      why: 'It waits.', options: [], several: false, recommendedIds: [], estimateMinutes: 5, neededBy: null, holdsUpWork: false, heldUpMinutes: null, askedAt: null, askedBy: 'You, via Codex',
      project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: true, forName: 'Avery', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false,
    }
    data.questions = [{ ...question, id: 'q1', title: 'Which plan?', createdAt: '2026-12-20T00:00:00Z' }, { ...question, id: 'q2', title: 'Which name?', createdAt: '2026-12-21T00:00:00Z' }]
    data.notifications = [{ id: 'n1', type: 'question', subjectKey: 'q2', title: 'Which name?', body: '', actionLabel: 'Answer', actionUrl: '/?question=q2', status: 'unread', dismissible: false, createdAt: '2026-12-21T00:00:00Z' }]
    renderHome('/?question=q2')
    const list = within(screen.getByRole('region', { name: 'Questions' }))
    expect(list.getByText('2 to answer · about 10 min')).toBeTruthy()
    expect(list.getByRole('button', { name: /Which name/ }).getAttribute('aria-expanded')).toBe('true')
    expect(list.getByRole('button', { name: /Which plan/ }).getAttribute('aria-expanded')).toBe('false')
    // Said once: the question's notice is not a second line.
    expect(screen.getAllByText('Which name?')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Need you/ }).textContent).toBe('Need you2None holds up work')
  })

  it('puts the chat box aside while a question is open, and Show more goes on where it was pressed', async () => {
    data.dock = { position: 'collapsed' }
    const question = {
      why: 'It waits.', options: [], several: false, recommendedIds: [], estimateMinutes: null, neededBy: null, holdsUpWork: false, heldUpMinutes: null, askedAt: null, askedBy: 'Codex',
      project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: true, forName: 'avery', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false, closed: false,
    }
    data.questions = [1, 2, 3, 4, 5, 6, 7].map(n => ({ ...question, id: `q${n}`, title: `Question ${n}`, createdAt: `2026-12-0${n}T00:00:00Z` }))
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more questions' }))
    await waitFor(() => expect((document.activeElement as HTMLElement).textContent).toContain('Question 6'))
    const aside = () => screen.getByTestId('floating-composer').parentElement!.classList.contains('hidden')
    expect(aside()).toBe(false)
    fireEvent.click(document.activeElement!)
    expect(aside()).toBe(true)
  })

  it('shows a question for somebody else as theirs', () => {
    data.question = {
      id: 'q9', title: 'Which plan?', why: 'It waits.', options: [], several: false, recommendedIds: [], estimateMinutes: null, neededBy: null, holdsUpWork: false, heldUpMinutes: null, askedAt: null, askedBy: 'Codex',
      project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: false, forName: 'sam', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null, mayUndo: false, closed: false, createdAt: '2026-12-20T00:00:00Z',
    }
    renderHome('/?question=q9')
    expect(within(screen.getByRole('region', { name: 'A question for sam' })).getByText('Waiting for sam.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Answer' })).toBeNull()
  })

  it('takes no room without questions, and says when the one a notice names is gone', () => {
    const { unmount } = renderHome()
    expect(screen.queryByRole('region', { name: 'Questions' })).toBeNull()
    unmount()
    data.questionError = Object.assign(new Error('gone'), { statusCode: 404 })
    renderHome('/?question=q9')
    expect(screen.getByText(/That question isn’t there any more/)).toBeTruthy()
    cleanup()
    data.questionError = new Error('no answer')
    renderHome('/?question=q9')
    expect(screen.queryByText(/isn’t there any more/)).toBeNull()
    expect(screen.getByText('The question you opened could not be read.')).toBeTruthy()
  })

  it('asks with the person’s own day, and again for the new one when the page stays open past midnight', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      vi.setSystemTime(new Date(2026, 10, 3, 23, 59, 30))
      renderHome()
      expect(data.workArgs.at(-1)).toEqual({ today: '2026-11-03', since: new Date(2026, 10, 3).toISOString() })
      act(() => { vi.advanceTimersByTime(60_000) })
      expect(data.workArgs.at(-1)).toEqual({ today: '2026-11-04', since: new Date(2026, 10, 4).toISOString() })
    } finally {
      vi.useRealTimers()
    }
  })

  it('has no Jump back in', () => {
    renderHome()
    expect(screen.queryByText('Jump back in')).toBeNull()
  })

  it('offers first suggestions, each starting a new conversation with the built-in agent in Chat @SC-722', async () => {
    renderHome()
    expect(screen.getAllByRole('button', { name: /What can you do\?|Set up my first project|Invite my team/ })).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Set up my first project' }))
    await waitFor(() => expect(where()).toBe('/chat/t/c99'))
    expect(data.start).toHaveBeenCalledWith({ home: 'PERSON', agentId: 'k', text: 'Set up my first project', clientMessageId: expect.any(String) })
  })

  it('says why a suggestion could not start a conversation, and stays', async () => {
    data.start.mockRejectedValue(new Error('There is no agent to talk to yet'))
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: 'What can you do?' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('no agent to talk to'))
    expect(where()).toBe('/')
  })

  it('draws no line about model access under the message box: the box itself says it @SC-722', () => {
    data.access = { canTalk: false, fix: 'org-access', isAdmin: false, added: { model: true, voice: true } }
    renderHome()
    expect(screen.queryByTestId('talk-access-line')).toBeNull()
  })

  it('sends an admin whose organisation is not set up to the setup @SC-722', () => {
    data.setup = { isAdmin: true, setupComplete: false }
    renderHome()
    expect(screen.getByText('the setup')).toBeTruthy()
  })

  it('replaces Home with the setup, so Back from the setup does not return to it', () => {
    data.setup = { isAdmin: true, setupComplete: false }
    const view = render(
      <MemoryRouter initialEntries={['/before', '/']} initialIndex={1}>
        <Routes>
          <Route path="/before" element={<span>before Home</span>} />
          <Route path="/" element={<HomePage />} />
          <Route path="/setup" element={<BackFromSetup />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(view.getByText('the setup')).toBeTruthy()
    fireEvent.click(view.getByRole('button', { name: 'Back' }))
    expect(view.getByText('before Home')).toBeTruthy()
  })
})
