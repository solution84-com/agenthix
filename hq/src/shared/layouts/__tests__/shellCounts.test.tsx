// @vitest-environment jsdom
/** The bell's count, as the shell reads it: what reached the person while a page is open is counted there and then (tasks.md T14). */
import { expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({ data: {} as Record<string, unknown>, refetch: vi.fn(), live: {} as Record<string, () => void> }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (op: string) => ({ data: h.data[op], refetch: op === 'getNotifications' ? h.refetch : vi.fn() }),
  getNotifications: 'getNotifications', getMyRunsGoingCount: 'getMyRunsGoingCount', getMyTasks: 'getMyTasks',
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
