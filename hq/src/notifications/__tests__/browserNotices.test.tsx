// @vitest-environment jsdom
/** Browser notices of new questions (Home and Questions spec, N4): asked once, only for what comes in while the page is open, and once over several pages. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ list: undefined as unknown, person: { id: 'mia' } as { id: string } | null }))
vi.mock('wasp/client/operations', () => ({ getNotifications: 'getNotifications', getDemoInfo: 'getDemoInfo', useQuery: (q: string, _args?: unknown, options?: { enabled?: boolean }) => ({ data: q === 'getNotifications' && options?.enabled !== false ? h.list : undefined }) }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: h.person }) }))
vi.mock('../../demo/useDemo', () => ({ useDemo: () => ({ on: false }) }))

import { AskForNotices } from '../../home/components/AskForNotices'
import { BrowserNoticesSection } from '../../settings/pages/BrowserNoticesSection'
import { firstToTell, noticesState } from '../browserNotices'
import { useBrowserNotices } from '../useBrowserNotices'

const shown: { title: string; tag?: string; onclick: (() => void) | null }[] = []
class FakeNotification {
  static permission = 'default'
  static requestPermission = vi.fn(async () => FakeNotification.permission)
  onclick: (() => void) | null = null
  tag?: string
  constructor(public title: string, options?: { tag?: string }) { this.tag = options?.tag; shown.push(this) }
  close() {}
}
const question = (id: string, more: object = {}) => ({ id, type: 'question', status: 'unread', title: `Which ${id}?`, detail: '', actionUrl: `/?question=${id}`, ...more })
function Page() { useBrowserNotices(); return <output>{useLocation().search}</output> }
const page = () => <MemoryRouter><Page /></MemoryRouter>

beforeEach(() => {
  vi.stubGlobal('Notification', FakeNotification)
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  FakeNotification.permission = 'default'
  FakeNotification.requestPermission.mockClear()
  shown.length = 0
  localStorage.clear()
  h.list = []
  h.person = { id: 'mia' }
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('asking to give them @SC-2656', () => {
  it('asks once: Turn on asks the browser, and Not now is remembered', async () => {
    const { unmount } = render(<AskForNotices />)
    FakeNotification.requestPermission.mockImplementationOnce(async () => (FakeNotification.permission = 'granted'))
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull())
    expect(noticesState()).toBe('on')
    unmount()
    localStorage.clear()
    render(<AskForNotices />)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('region')).toBeNull()
    expect(noticesState()).toBe('off')
  })
  it('is not asked where the browser can’t, or was told not to, and Settings says which', () => {
    FakeNotification.permission = 'denied'
    render(<><AskForNotices /><BrowserNoticesSection /></>)
    expect(screen.queryByRole('region')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByText(/^Blocked in this browser/)).toBeTruthy()
  })
  it('is turned off in Settings', () => {
    FakeNotification.permission = 'granted'
    localStorage.setItem('agenthix:question-notices', 'on')
    render(<BrowserNoticesSection />)
    fireEvent.click(screen.getByRole('switch', { name: 'New questions' }))
    expect(noticesState()).toBe('off')
  })
})

describe('telling of a question @SC-2656', () => {
  const on = () => { FakeNotification.permission = 'granted'; localStorage.setItem('agenthix:question-notices', 'on') }
  const comesIn = (view: ReturnType<typeof render>, list: unknown[]) => { h.list = list; view.rerender(page()); act(() => { vi.advanceTimersByTime(1_500) }) }

  it('tells of one that comes in while they are elsewhere, once, and opens it', () => {
    vi.useFakeTimers()
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    on()
    h.list = [question('old')]
    const view = render(page())
    comesIn(view, [question('old'), question('new'), question('answered', { status: 'handled' }), { ...question('other'), type: 'task_waiting' }])
    comesIn(view, [question('old'), question('new')])
    expect(shown.map(n => [n.title, n.tag])).toEqual([['Which new?', 'new']])
    act(() => shown[0]!.onclick!())
    expect(screen.getByRole('status').textContent).toBe('?question=new')
  })
  it('asks nothing before somebody signs in, and what waited for them then is no news', () => {
    localStorage.setItem('agenthix:question-notices', 'on')
    FakeNotification.permission = 'granted'
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    vi.useFakeTimers()
    const { rerender } = render(page())
    h.person = null
    h.list = [question('plan')]
    rerender(page())
    h.person = { id: 'sam' }
    rerender(page())
    act(() => { vi.advanceTimersByTime(2_000) })
    expect(shown).toHaveLength(0)
    h.list = [question('plan'), question('price')]
    rerender(page())
    act(() => { vi.advanceTimersByTime(2_000) })
    expect(shown.map(n => n.title)).toEqual(['Which price?'])
  })

  it('says nothing while they look at HQ, here or in another page, or with it off', () => {
    vi.useFakeTimers()
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    on()
    const view = render(page())
    comesIn(view, [question('a')])
    focus.mockReturnValue(false)
    // Another page of this browser told of it first.
    expect(firstToTell('b')).toBe(true)
    comesIn(view, [question('a'), question('b')])
    localStorage.setItem('agenthix:question-notices', 'off')
    act(() => { window.dispatchEvent(new Event('focus')) })
    comesIn(view, [question('a'), question('b'), question('c')])
    expect(shown).toEqual([])
  })
})
