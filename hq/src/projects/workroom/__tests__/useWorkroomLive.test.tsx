// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const socket = vi.hoisted(() => ({ onStatus: () => {} }))
vi.mock('wasp/client/webSocket', () => ({ useSocketListener: (_event: string, listener: () => void) => { socket.onStatus = listener } }))

import { useWorkroomActs } from '../useWorkroomLive'

describe('what keeps a Workroom live @SC-1930', () => {
  it('a tick lets a read under way finish, so one that fails slowly is seen to fail; a run that changed reads afresh', () => {
    const refetch = vi.fn()
    const { rerender } = renderHook(({ now }) => useWorkroomActs(refetch, now), { initialProps: { now: new Date(0) } })
    rerender({ now: new Date(15_000) })
    expect(refetch.mock.calls).toEqual([[{ cancelRefetch: false }], [{ cancelRefetch: false }]])
    socket.onStatus()
    expect(refetch).toHaveBeenLastCalledWith()
  })
})
