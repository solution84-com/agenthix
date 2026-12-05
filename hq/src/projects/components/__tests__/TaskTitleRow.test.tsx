// @vitest-environment jsdom
/** A task's page carries its pin right of its title, and showing it records the open (navigation, places.md L12, L13). */
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const pins: { data: unknown } = { data: [] }
const pin = vi.fn().mockResolvedValue(undefined)
const unpin = vi.fn().mockResolvedValue(undefined)
const recordOpen = vi.fn().mockResolvedValue(undefined)

vi.mock('wasp/client/operations', () => ({
  getPins: { name: 'getPins' },
  pinItem: { name: 'pinItem' },
  unpinItem: { name: 'unpinItem' },
  recordOpen: (args: unknown) => recordOpen(args),
  useQuery: () => pins,
  useAction: (op: { name: string }) => (op.name === 'pinItem' ? pin : unpin),
}))

import { TaskTitleRow } from '../TaskTitleRow'

beforeEach(() => {
  pins.data = []
  pin.mockClear()
  unpin.mockClear()
  recordOpen.mockClear()
})

const row = (props: Partial<React.ComponentProps<typeof TaskTitleRow>> = {}) =>
  React.createElement(TaskTitleRow, { taskId: 't1', title: 'Write the launch page', onSave: async () => {}, ...props })

describe('a task’s title row', () => {
  it('pins the task from beside its title, by the task’s id', async () => {
    render(row())
    fireEvent.click(screen.getByRole('button', { name: 'Pin Write the launch page' }))
    await waitFor(() => expect(pin).toHaveBeenCalledWith({ kind: 'TASK', itemId: 't1' }))
  })

  it('shows the pin filled when the task is pinned, and unpins it', async () => {
    pins.data = [{ kind: 'TASK', itemId: 't1' }]
    render(row())
    const button = screen.getByRole('button', { name: 'Unpin Write the launch page' })
    expect(button.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button)
    await waitFor(() => expect(unpin).toHaveBeenCalledWith({ kind: 'TASK', itemId: 't1' }))
  })

  it('a reader who may not change it can still pin it', () => {
    render(row({ readOnly: true }))
    expect(screen.getByRole('heading', { name: /Write the launch page/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Pin Write the launch page' })).toBeTruthy()
  })

  it('records the open once, however often it is drawn', () => {
    const { rerender } = render(row())
    rerender(row({ title: 'Renamed' }))
    expect(recordOpen).toHaveBeenCalledTimes(1)
    expect(recordOpen).toHaveBeenCalledWith({ kind: 'TASK', itemId: 't1' })
  })
})
