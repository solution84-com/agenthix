// @vitest-environment jsdom
/** On a phone a board or a Workroom is pinned from its page's ⋯: a Pin / Unpin row (navigation P20; owner, 5 Dec). */
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'

const query: { data: unknown } = { data: [] }
const pin = vi.fn()
const unpin = vi.fn()
vi.mock('wasp/client/operations', () => ({
  getPins: { name: 'getPins' }, pinItem: { name: 'pinItem' }, unpinItem: { name: 'unpinItem' },
  useQuery: () => query,
  useAction: (op: { name: string }) => (op.name === 'pinItem' ? pin : unpin),
}))

import { usePinPhoneAction } from '../components/usePinPhoneAction'

beforeEach(() => {
  query.data = []
  pin.mockReset().mockResolvedValue(undefined)
  unpin.mockReset().mockResolvedValue(undefined)
})

describe('the ⋯ row that pins an item on a phone', () => {
  it('says Pin <name> with the pin, and pins the item', async () => {
    const { result } = renderHook(() => usePinPhoneAction('BOARD', 'b1', 'Roadmap'))
    expect(result.current.action).toMatchObject({ label: 'Pin Roadmap', icon: 'pin' })
    await act(async () => { result.current.action!.onSelect() })
    expect(pin).toHaveBeenCalledWith({ kind: 'BOARD', itemId: 'b1' })
  })

  it('says Unpin <name> with the crossed-out pin when it is pinned, and unpins it', async () => {
    query.data = [{ kind: 'BOARD', itemId: 'b1' }]
    const { result } = renderHook(() => usePinPhoneAction('BOARD', 'b1', 'Roadmap'))
    expect(result.current.action).toMatchObject({ label: 'Unpin Roadmap', icon: 'unpin' })
    await act(async () => { result.current.action!.onSelect() })
    expect(unpin).toHaveBeenCalledWith({ kind: 'BOARD', itemId: 'b1' })
  })

  it('has no row before the pins are read, nor for an item that has no id', () => {
    query.data = undefined
    expect(renderHook(() => usePinPhoneAction('BOARD', 'b1', 'Roadmap')).result.current.action).toBeNull()
    query.data = []
    expect(renderHook(() => usePinPhoneAction('BOARD', null, 'Roadmap')).result.current.action).toBeNull()
  })

  it('says a pin that failed in the pin’s dialog, with Try again', async () => {
    pin.mockRejectedValueOnce(new Error('HQ refused it'))
    function Page() {
      const { action, dialog } = usePinPhoneAction('WORKROOM', 'p1', 'Website relaunch’s Workroom')
      return <>{dialog}<button type="button" onClick={action?.onSelect}>row</button></>
    }
    render(<Page />)
    await act(async () => { screen.getByRole('button', { name: 'row' }).click() })
    expect(await screen.findByText('It was not pinned')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
