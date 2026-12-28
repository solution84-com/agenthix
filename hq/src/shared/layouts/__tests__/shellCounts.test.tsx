// @vitest-environment jsdom
/** The bell's count, as the shell reads it: what reached the person while a page is open is counted there and then (tasks.md T14). */
import { expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, refetch: vi.fn(), again: vi.fn(), live: {} as Record<string, () => void> }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string) => ({ data: h.data[op], refetch: op === 'getNotifications' ? h.refetch : op === 'getMyQuestions' ? h.again : vi.fn() }),
  getNotifications: 'getNotifications', getMyRunsGoingCount: 'getMyRunsGoingCount', getMyTasks: 'getMyTasks', getMyQuestions: 'getMyQuestions',
}))
vi.mock('wasp/client/webSocket', () => ({ useSocketListener: (event: string, f: () => void) => { h.live[event] = f } }))

import { useShellCounts } from '../useShellCounts'

it('counts being named until it is seen, and reads again when it is told something changed @SC-734', () => {
  h.data.getNotifications = [{ type: 'task_mention', status: 'unread' }, { type: 'task_mention', status: 'read' }, { type: 'scheduled_change', status: 'unread' }]
  const { result } = renderHook(() => useShellCounts())
  expect(result.current.unreadNotifications).toBe(1)
  act(() => h.live['notifications:changed']!())
  expect(h.refetch).toHaveBeenCalledTimes(1)
})

it('counts the questions still to answer apart from the bell, and reads them again when something changed @SC-2675', () => {
  h.data.getNotifications = [{ type: 'question', status: 'unread' }]
  h.data.getMyQuestions = [{ state: 'OPEN', closed: false }, { state: 'OPEN', closed: true }, { state: 'ANSWERED', closed: false }]
  h.again.mockClear()
  const { result } = renderHook(() => useShellCounts())
  expect(result.current).toMatchObject({ openQuestions: 1, unreadNotifications: 0 })
  act(() => h.live['notifications:changed']!())
  expect(h.again).toHaveBeenCalledTimes(1)
})
