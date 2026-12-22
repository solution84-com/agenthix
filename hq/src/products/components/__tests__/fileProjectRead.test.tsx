// @vitest-environment jsdom
/** File a project says when the projects could not be read, in place of an empty list to choose from. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ query: {} as Record<string, unknown>, refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  getProjects: 'getProjects', updateProject: 'updateProject', useAction: () => vi.fn(),
  useQuery: () => ({ data: undefined, error: null, dataUpdatedAt: Date.now(), refetch: h.refetch, ...h.query }),
}))

import { FileProjectDialog } from '../FileProjectDialog'
import { READ_FAILURES } from '../../../shared/testing/readFailures'

const show = () => render(<FileProjectDialog program={{ id: 'g1', name: 'Launch' } as never} open onClose={vi.fn()} />)
afterEach(cleanup)

describe('File a project when the projects cannot be read @SC-1929', () => {
  it.each(READ_FAILURES)('%s', (_, error, words, again) => {
    h.query = { error }
    show()
    expect(screen.queryByLabelText('Project')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain(words)
    if (again) fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.refetch).toHaveBeenCalledTimes(again ? 1 : 0)
    h.refetch.mockReset()
  })

  it('keeps an old list to choose from, and says how old it is @SC-1930', () => {
    h.query = { data: [{ id: 'p1', name: 'Website', programId: null, personalOwnerId: null }], error: new TypeError('Failed to fetch'), dataUpdatedAt: Date.now() - 300_000 }
    show()
    expect(screen.getByRole('option', { name: 'Website' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Not up to date')
  })
})
