// @vitest-environment jsdom
/**
 * A project's page records the open in HQ, the switchers' and the Projects panel's Recent (navigation, places.md L13):
 * once it has read the project for the viewer, and never Your space's own project. Your space's Workroom is its Runs.
 */
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook } from '@testing-library/react'

const recordOpen = vi.fn()
vi.mock('wasp/client/operations', () => ({ recordOpen: (args: unknown) => recordOpen(args) }))

import { RecordWorkroomOpen, useRecordProjectOpen } from '../recordPlaceOpen'

beforeEach(() => {
  recordOpen.mockReset()
  recordOpen.mockResolvedValue(undefined)
  localStorage.clear()
})

describe('a project’s open, recorded in HQ', () => {
  it('records a project read for its page, once per project shown', () => {
    const { rerender } = renderHook(({ p }) => useRecordProjectOpen(p), { initialProps: { p: { id: 'a' } as { id: string } | undefined } })
    rerender({ p: { id: 'a' } })
    rerender({ p: { id: 'b' } })
    expect(recordOpen.mock.calls.map(c => c[0])).toEqual([{ kind: 'PROJECT', itemId: 'a' }, { kind: 'PROJECT', itemId: 'b' }])
  })

  it('records nothing before the project is read, and never Your space’s own project', () => {
    const { rerender } = renderHook(({ p }) => useRecordProjectOpen(p), { initialProps: { p: undefined as { id: string; personalSpace?: boolean } | undefined } })
    rerender({ p: { id: 'me', personalSpace: true } })
    expect(recordOpen).not.toHaveBeenCalled()
  })

  it('keeps nothing in the browser any more', () => {
    renderHook(() => useRecordProjectOpen({ id: 'a' }))
    expect(localStorage.length).toBe(0)
  })

  it('records Your space’s Runs as its Workroom', () => {
    render(React.createElement(RecordWorkroomOpen, { projectId: 'me' }))
    expect(recordOpen).toHaveBeenCalledWith({ kind: 'WORKROOM', itemId: 'me' })
  })
})
