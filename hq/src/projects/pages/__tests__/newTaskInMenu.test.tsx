// @vitest-environment jsdom
/** New task in…: the places to choose from, and what is said when they cannot be read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

type Read = { data?: unknown; error?: unknown }
const h = vi.hoisted(() => ({ reads: {} as Record<string, Read>, tried: [] as string[] }))
vi.mock('wasp/client/operations', () => ({
  getProjects: 'getProjects', getMyPersonalProject: 'getMyPersonalProject',
  useQuery: (q: string) => ({ data: h.reads[q]?.data, error: h.reads[q]?.error ?? null, refetch: () => h.tried.push(q) }),
}))

import { NewTaskInMenu } from '../NewTaskInMenu'

const away = new TypeError('Failed to fetch')
const web = { id: 'p1', key: 'WEB', name: 'Website', isMember: true, myRole: 'MEMBER', personalOwnerId: null }
const show = () => render(<NewTaskInMenu onChoose={vi.fn()} onClose={vi.fn()} />)
const places = () => screen.queryAllByRole('menuitem').map(b => b.textContent)

beforeEach(() => { h.reads = {}; h.tried = [] })
afterEach(cleanup)

describe('New task in… @SC-1929', () => {
  it('says the projects could not be read, with Try again, and never Loading… for ever', () => {
    h.reads = { getProjects: { error: away }, getMyPersonalProject: { data: { id: 'p0', key: 'ME' } } }
    show()
    expect(screen.getByText('New task in…')).toBeTruthy()
    expect(screen.queryByText('Loading…')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Your projects could not be read. Try again')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(h.tried).toEqual(['getProjects'])
  })

  it('still offers the projects when Your space could not be read', () => {
    h.reads = { getProjects: { data: [web] }, getMyPersonalProject: { error: away } }
    show()
    expect(places().map(t => t?.endsWith('Website'))).toEqual([true])
    expect(screen.getByRole('status').textContent).toBe('Your space could not be read. Try again')
  })

  it('says Loading… only while they are read', () => {
    show()
    expect(screen.getByText('Loading…')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})
