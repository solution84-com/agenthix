// @vitest-environment jsdom
/** A workspace's page carries its pin right of its name, and showing it records the open (navigation L12, L13). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'

const h = vi.hoisted(() => ({
  workspace: { data: undefined as unknown, error: null as unknown },
  pins: [] as unknown[],
  pinItem: vi.fn((_args: unknown) => Promise.resolve()),
  recordOpen: vi.fn((_args: unknown) => Promise.resolve()),
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (name: string) => name === 'getWorkspace' ? { ...h.workspace, refetch: vi.fn() }
    : name === 'getPins' ? { data: h.pins }
    : { data: { git: true, canAct: true, main: { name: 'main', head: 'h1', versionCount: 1 }, branches: [] }, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() },
  useAction: (name: string) => (name === 'pinItem' ? h.pinItem : vi.fn()),
  getWorkspace: 'getWorkspace', getWorkspaceBranches: 'getWorkspaceBranches', getPins: 'getPins', pinItem: 'pinItem', unpinItem: 'unpinItem',
  recordOpen: (args: unknown) => h.recordOpen(args),
}))
vi.mock('../../storage/pages/filesToolData', () => ({ useWorkspaces: () => ({ workspaces: [] }) }))
vi.mock('../hooks/useWorkspaceLive', () => ({
  useWorkspaceLive: () => ({ changes: null, event: null }), useOnWorkspaceChange: () => {},
  WorkspaceChangesContext: React.createContext(null), WorkspaceEventContext: React.createContext(null),
}))
vi.mock('../../shared/layouts/AppShell', () => ({ AppShell: (p: { children: React.ReactNode }) => <div>{p.children}</div> }))
vi.mock('../components/CantOpen', () => ({ CantOpenWorkspace: () => <p>cannot open</p>, CantReadBranches: () => null, isRefused: () => true }))
vi.mock('../components/WorkspaceViewBody', () => ({ WorkspaceViewBody: (p: { pin?: React.ReactNode }) => <div data-testid="body">{p.pin}</div> }))

import { WorkspaceViewPage } from '../pages/WorkspaceViewPage'
import { TopBar } from '../components/TopBar'

const SITE = { id: 'w1', name: 'site', ownerType: 'project', ownerId: 'p1', ownerKey: 'WEB', ownerName: 'Website' }
const show = () => render(<MemoryRouter initialEntries={['/workspaces/w1/view']}><Routes><Route path="/workspaces/:workspaceId/view" element={<WorkspaceViewPage />} /></Routes></MemoryRouter>)

beforeEach(() => {
  h.workspace = { data: SITE, error: null }
  h.pins = []
  h.pinItem.mockClear()
  h.recordOpen.mockClear()
})
afterEach(cleanup)

describe('a workspace’s pin and its open', () => {
  it('gives the view the workspace’s pin, which pins it by its id', async () => {
    show()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pin site' })) })
    expect(h.pinItem).toHaveBeenCalledWith({ kind: 'WORKSPACE', itemId: 'w1' })
  })

  it('shows it filled when pinned', () => {
    h.pins = [{ kind: 'WORKSPACE', itemId: 'w1' }]
    show()
    expect(screen.getByRole('button', { name: 'Unpin site' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('records the open once the workspace is read, and not for one that could not be opened', () => {
    show()
    expect(h.recordOpen).toHaveBeenCalledTimes(1)
    expect(h.recordOpen).toHaveBeenCalledWith({ kind: 'WORKSPACE', itemId: 'w1' })
    cleanup()
    h.recordOpen.mockClear()
    h.workspace = { data: undefined, error: Object.assign(new Error('Not found'), { statusCode: 404 }) }
    show()
    expect(h.recordOpen).not.toHaveBeenCalled()
  })

  it('sits right of the workspace’s name in the top bar', () => {
    render(
      <MemoryRouter>
        <TopBar backHref="/" backLabel="Website" workspaceName="site" workspaces={[]} crumbs={[]} next={null} onAbout={() => {}}
          pin={<button type="button">Pin site</button>} />
      </MemoryRouter>,
    )
    const nav = screen.getByRole('navigation', { name: 'Where you are' })
    const name = screen.getByText('site', { selector: 'span' })
    const pin = screen.getByRole('button', { name: 'Pin site' })
    expect(nav.contains(pin)).toBe(true)
    expect(name.compareDocumentPosition(pin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
