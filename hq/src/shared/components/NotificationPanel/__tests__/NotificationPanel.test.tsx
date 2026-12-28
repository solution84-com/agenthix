// @vitest-environment jsdom
/**
 * The Notifications panel (every screen reviewed spec §6): Needs you, then
 * Earlier; two lines and one action per item; seen once in view.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

const useQuery = vi.hoisted(() => vi.fn())
const dismiss = vi.hoisted(() => vi.fn())
const markRead = vi.hoisted(() => vi.fn())
const approveManifest = vi.hoisted(() => vi.fn())
const getTaskByKey = vi.hoisted(() => vi.fn())
const getTaskSession = vi.hoisted(() => vi.fn())
const getSessionPendingManifest = vi.hoisted(() => vi.fn())
vi.mock('wasp/client/operations', () => ({
  useQuery,
  useAction: (op: unknown) => (op === 'dismissNotification' ? dismiss : op === 'approveManifest' ? approveManifest : markRead),
  approveManifest: 'approveManifest',
  getTaskByKey, getTaskSession, getSessionPendingManifest, getMyRuns: 'getMyRuns',
  getNotifications: 'getNotifications',
  dismissNotification: 'dismissNotification',
  markNotificationsRead: 'markNotificationsRead',
}))
vi.mock('../../../hooks/useAgentImageUrl', () => ({ useAgentImageUrl: () => null }))
vi.mock('../../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../../../context/useShellPanels', () => ({ useShellPanels: () => ({ close: vi.fn() }) }))

import { NotificationPanel } from '../NotificationPanel'

const at = new Date().toISOString()
const approval = {
  id: 'n1', type: 'tool_approval', title: 'Approval needed on WEB-27', body: 'long', actionLabel: 'Review the request',
  actionUrl: '/tasks/WEB-27', status: 'unread', createdAt: at,
  task: { key: 'WEB-27', title: 'Fix the checkout redirect', agent: { name: 'Frontend dev', avatarUrl: null } },
  detail: '', command: 'npm run deploy:preview',
}
const credential = {
  id: 'n2', type: 'credential_health', title: 'Claude sign-in expired on HQ', body: 'Runs on this site stop until it is renewed',
  actionLabel: 'View execution sites', actionUrl: '/admin/where-work-runs', status: 'read', createdAt: at, task: null,
  detail: 'Runs on this site stop until it is renewed', command: null,
}
const handled = {
  id: 'n3', type: 'task_waiting', title: 'WEB-24 needs you', body: 'b', actionLabel: 'Open the task', actionUrl: '/tasks/WEB-24',
  status: 'handled', createdAt: at, task: { key: 'WEB-24', title: 'Write the launch email', agent: null },
  detail: 'reached its 30 min limit', command: null,
}

const mention = {
  id: 'n4', type: 'task_mention', title: 'You were named in a comment', body: 'b', actionLabel: 'Open the comment', actionUrl: '/tasks/WEB-30?tab=comments&comment=c1',
  status: 'unread', createdAt: at, task: { key: 'WEB-30', title: 'Agree the date', agent: null }, detail: 'Grower named you in a comment', command: null,
}

const question = { ...credential, id: 'n5', type: 'question', title: 'Which oven?', actionLabel: 'Answer', actionUrl: '/?question=q1', detail: '' }

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>
}

function show(list: unknown[]) {
  useQuery.mockReturnValue({ data: list, refetch: vi.fn() })
  const onOpenRequest = vi.fn()
  render(<MemoryRouter><NotificationPanel onOpenRequest={onOpenRequest} /><Where /></MemoryRouter>)
  return onOpenRequest
}

let observed: { cb: IntersectionObserverCallback; targets: Element[] } | null = null
class FakeObserver {
  targets: Element[] = []
  constructor(cb: IntersectionObserverCallback) { observed = { cb, targets: this.targets } }
  observe(el: Element) { this.targets.push(el) }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.clearAllMocks()
  observed = null
  vi.stubGlobal('IntersectionObserver', FakeObserver)
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('the Notifications panel @SC-524 @SC-525 @SC-526 @SC-529 @SC-1935', () => {
  it('lists what needs the person first, then Earlier', () => {
    show([handled, approval, credential])
    expect(screen.getAllByRole('region').map(r => r.getAttribute('aria-label'))).toEqual(['Needs you', 'Earlier'])
    const now = within(screen.getByRole('region', { name: 'Needs you' }))
    expect(now.getByText('Fix the checkout redirect')).toBeTruthy()
    expect(now.getByText('Claude sign-in expired on HQ')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Earlier' })).getByText('Write the launch email')).toBeTruthy()
  })

  it('draws a request in two lines: its key and task, then what it wants to run', () => {
    show([approval])
    expect(screen.getByText('WEB-27')).toBeTruthy()
    expect(screen.getByText('npm run deploy:preview').tagName).toBe('CODE')
    expect(screen.getByText(/Wants to run/)).toBeTruthy()
  })

  it('approves a tool request at once with its one button, and opens no view', async () => {
    getTaskByKey.mockResolvedValue({ id: 't1' })
    getTaskSession.mockResolvedValue({ id: 's1' })
    getSessionPendingManifest.mockResolvedValue({ runId: 'r1', sessionId: 's1' })
    approveManifest.mockResolvedValue(undefined)
    const onOpenRequest = show([approval])
    expect(screen.getAllByRole('button').filter(b => b.textContent === 'Approve')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Approve…' })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Approve' })) })
    expect(approveManifest).toHaveBeenCalledWith({ runId: 'r1', sessionId: 's1' })
    expect(onOpenRequest).not.toHaveBeenCalled()
  })

  it('opens the request in the panel when the tile is tapped, without approving', () => {
    const onOpenRequest = show([approval])
    fireEvent.click(screen.getByText('Fix the checkout redirect'))
    expect(onOpenRequest).toHaveBeenCalledWith('WEB-27')
    expect(approveManifest).not.toHaveBeenCalled()
  })

  it('says a failed Approve in the dialog, and opens no view', async () => {
    getTaskByKey.mockResolvedValue({ id: 't1' })
    getTaskSession.mockResolvedValue({ id: 's1' })
    getSessionPendingManifest.mockResolvedValue({ runId: 'r1', sessionId: 's1' })
    approveManifest.mockRejectedValue(new Error('The site did not take the answer.'))
    const onOpenRequest = show([approval])
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Approve' })) })
    expect(screen.getByRole('dialog').textContent).toContain('The site did not take the answer.')
    expect(onOpenRequest).not.toHaveBeenCalled()
  })

  it('opens the request instead when nothing was left to approve', async () => {
    getTaskByKey.mockResolvedValue({ id: 't1' })
    getTaskSession.mockResolvedValue({ id: 's1' })
    getSessionPendingManifest.mockResolvedValue(null)
    const onOpenRequest = show([approval])
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Approve' })) })
    expect(approveManifest).not.toHaveBeenCalled()
    expect(onOpenRequest).toHaveBeenCalledWith('WEB-27')
  })

  it('marks what is already in view seen when the panel opens, with no scrolling and no observer event', () => {
    vi.useFakeTimers()
    vi.stubGlobal('IntersectionObserver', undefined)
    const rect = (top: number, bottom: number) => ({ top, bottom, height: bottom - top }) as DOMRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.dataset.itemId ? rect(10, 60) : rect(0, 400)
    })
    show([approval, credential])
    act(() => { vi.advanceTimersByTime(1000) })
    expect(markRead).toHaveBeenCalledWith({ ids: ['n1'] })
    vi.restoreAllMocks()
  })

  it("goes to a notice's page with its one action, named as the notice names it", () => {
    show([credential])
    fireEvent.click(screen.getByRole('button', { name: 'View execution sites' }))
    expect(screen.getByTestId('where').textContent).toBe('/admin/where-work-runs')
  })

  it('names a waiting notice\'s action as the notice does, and falls back to its kind\'s, then Open', () => {
    show([{ ...handled, id: 'w1', status: 'unread' }, { ...credential, id: 'c1', actionLabel: null }, { ...credential, id: 'c2', type: 'site_upgrade', actionLabel: null }])
    expect(screen.getByRole('button', { name: 'Open the task' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Renew' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy()
  })

  it('dismisses an earlier item with its ✕, and offers no ✕ on one that needs the person', () => {
    show([credential, handled])
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(dismiss).toHaveBeenCalledWith({ id: 'n3' })
  })

  it('marks what came into view seen, in one call, and only what was unread', () => {
    vi.useFakeTimers()
    show([approval, credential])
    expect(observed!.targets.map(t => (t as HTMLElement).dataset.itemId)).toEqual(['n1'])
    act(() => {
      observed!.cb([{ isIntersecting: true, target: observed!.targets[0] } as unknown as IntersectionObserverEntry], {} as IntersectionObserver)
      vi.advanceTimersByTime(1000)
    })
    expect(markRead).toHaveBeenCalledTimes(1)
    expect(markRead).toHaveBeenCalledWith({ ids: ['n1'] })
  })

  it('keeps one that names them looking new while the panel stays open, though being in view marks it seen', () => {
    const panel = () => <MemoryRouter><NotificationPanel onOpenRequest={vi.fn()} /></MemoryRouter>
    useQuery.mockReturnValue({ data: [mention], refetch: vi.fn() })
    const { rerender, unmount } = render(panel())
    useQuery.mockReturnValue({ data: [{ ...mention, status: 'read' }], refetch: vi.fn() })
    rerender(panel())
    expect(screen.getByRole('listitem').className).not.toContain('opacity-80')
    unmount()
    render(panel())
    expect(screen.getByRole('listitem').className).toContain('opacity-80')
    expect(screen.queryByLabelText('Not seen')).toBeNull()
  })

  it('lists being named under Earlier, not greyed until it is seen', () => {
    show([mention, { ...mention, id: 'n5', status: 'read' }, handled])
    expect(screen.queryByRole('region', { name: 'Needs you' })).toBeNull()
    const [unseen, seen, old] = within(screen.getByRole('region', { name: 'Earlier' })).getAllByRole('listitem')
    expect(within(unseen!).getByLabelText('Not seen')).toBeTruthy()
    expect(unseen!.className).not.toContain('opacity-80')
    expect(seen!.className).toContain('opacity-80')
    expect(old!.className).toContain('opacity-80')
  })

  it('says so when there is nothing', () => {
    show([])
    expect(screen.getByText("You're all caught up")).toBeTruthy()
  })
})

describe('a question in the panel @SC-2675', () => {
  const heading = () => screen.getByRole('region', { name: 'Needs you' }).firstElementChild!.textContent
  it('is listed under Needs you, which counts everything but it', () => {
    show([question, credential])
    expect(screen.getByText('Which oven?')).toBeTruthy()
    expect(heading()).toBe('Needs you1')
    cleanup()
    show([question])
    expect(heading()).toBe('Needs you')
  })
})
