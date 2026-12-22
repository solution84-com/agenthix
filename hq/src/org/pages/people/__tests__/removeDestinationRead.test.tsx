// @vitest-environment jsdom
/** Removing a person: a project whose people could not be read says so, and its tasks may still be left waiting. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ query: {} as Record<string, unknown>, refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getProjectMembers: 'getProjectMembers',
  useQuery: () => ({ data: undefined, error: null, dataUpdatedAt: Date.now(), refetch: h.refetch, ...h.query }),
}))

import { RemoveDestinationRow } from '../RemoveDestinationRow'

const project = { id: 'p1', key: 'WEB', name: 'Website', openTaskCount: 2 }
const show = (onChoose = vi.fn()) => { render(<ul><RemoveDestinationRow project={project} personId="u1" personName="Dana" choice={undefined} onChoose={onChoose} /></ul>); return onChoose }
afterEach(cleanup)

describe('where a removed person’s tasks go, when a project’s people cannot be read @SC-1929', () => {
  it('says so with Try again, and still offers to leave them waiting', () => {
    h.query = { error: new TypeError('Failed to fetch') }
    const chosen = show()
    expect(screen.getByRole('status').textContent).toBe('The people of Website could not be read. Try again')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.refetch).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByLabelText('Open tasks in Website'), { target: { value: 'wait' } })
    expect(chosen).toHaveBeenCalledWith({ kind: 'wait' })
  })

  it('says nothing once they are read', () => {
    h.query = { data: [] }
    show()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
