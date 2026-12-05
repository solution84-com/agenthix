// @vitest-environment jsdom
/** An item's own page records the open in HQ (navigation, places.md L13): once per showing, and never in its way. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const recordOpen = vi.fn()
vi.mock('wasp/client/operations', () => ({ recordOpen: (args: unknown) => recordOpen(args) }))

import { useRecordOpen } from '../useRecordOpen'

beforeEach(() => {
  recordOpen.mockReset()
  recordOpen.mockResolvedValue(undefined)
})

describe('useRecordOpen', () => {
  it('records the item once when its page is shown, not on every render', () => {
    const { rerender } = renderHook(({ id }) => useRecordOpen('BOARD', id), { initialProps: { id: 'b1' as string | undefined } })
    rerender({ id: 'b1' })
    rerender({ id: 'b1' })
    expect(recordOpen).toHaveBeenCalledTimes(1)
    expect(recordOpen).toHaveBeenCalledWith({ kind: 'BOARD', itemId: 'b1' })
  })

  it('records another item when the page shows another, and again when it comes back', () => {
    const { rerender } = renderHook(({ id }) => useRecordOpen('TASK', id), { initialProps: { id: 'a' as string | undefined } })
    rerender({ id: 'b' })
    rerender({ id: 'a' })
    expect(recordOpen.mock.calls.map(c => (c[0] as { itemId: string }).itemId)).toEqual(['a', 'b', 'a'])
  })

  it('records nothing before the item is read', () => {
    renderHook(() => useRecordOpen('SPACE', undefined))
    renderHook(() => useRecordOpen('SPACE', null))
    expect(recordOpen).not.toHaveBeenCalled()
  })

  it('a failed record is silent: the page carries on', async () => {
    recordOpen.mockRejectedValue(new Error('HQ did not answer'))
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    expect(() => renderHook(() => useRecordOpen('ARTEFACT', 'x'))).not.toThrow()
    await new Promise(r => setTimeout(r, 0))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('a record that throws before it is sent is silent too', () => {
    recordOpen.mockImplementation(() => { throw new Error('no connection') })
    expect(() => renderHook(() => useRecordOpen('WORKROOM', 'p'))).not.toThrow()
  })
})
