// @vitest-environment jsdom
/**
 * Where artefacts are listed beyond the conversation (artefacts spec section 6): Your artefacts, a page of its own beside
 * Your tasks, and a shared project's Artefacts tool.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { artefact as atNoon } from './artefactFixture'

/** Published moments ago by the clock the screens read. */
const artefact = (over: Parameters<typeof atNoon>[0] = {}) => atNoon(over, new Date())

const h = vi.hoisted(() => ({ data: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({
  getYourArtefacts: 'getYourArtefacts', getProjectArtefacts: 'getProjectArtefacts', getPlaceArtefacts: 'getPlaceArtefacts',
  useQuery: (_op: string, _a: unknown, opts?: { enabled?: boolean }) => {
    return { data: opts?.enabled === false ? undefined : h.data, error: null, refetch: vi.fn(), dataUpdatedAt: Date.now() }
  },
}))
vi.mock('../../shared/layouts/AppLayout', () => ({ AppLayout: ({ title, children }: { title: string; children: React.ReactNode }) => <main><h1>{title}</h1>{children}</main> }))
vi.mock('../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => ({ open: vi.fn() }) }))
vi.mock('../../storage/pages/FilesTool', () => ({ FilesTool: () => null }))
vi.mock('../../storage/pages/KnowledgeTool', () => ({ KnowledgeTool: () => null }))
vi.mock('../../storage/pages/WorkspacesTool', () => ({ WorkspacesTool: () => null }))

import { YourArtefactsPage } from '../pages/YourArtefactsPage'
import { filesToolGroup } from '../../storage/pages/filesToolGroup'

beforeEach(() => { h.data = undefined })
afterEach(cleanup)

describe('Your artefacts @SC-2246', () => {
  it('lists every artefact the person may see, naming its place and its conversation', () => {
    h.data = { artefacts: [{ ...artefact(), conversationTitle: 'Launch plan', taskId: null, place: { kind: 'project', name: 'Storefront', key: 'SF' } }] }
    render(<YourArtefactsPage />)
    expect(screen.getByText('Page · Storefront · Conversation “Launch plan” · updated just now')).toBeTruthy()
  })
})

describe("a project's tools @SC-2251", () => {
  const ids = (artefactsOf?: string) => filesToolGroup({ owner: { ownerType: 'project', ownerId: 'p1' }, siteLabel: null, counts: {}, artefactsOf }).tools.map(t => t.id)
  it('have Artefacts after Files for a shared project (the caller passes the project then)', () => {
    expect(ids('p1')).toEqual(['files', 'artefacts', 'knowledge', 'workspaces'])
    expect(ids()).toEqual(['files', 'knowledge', 'workspaces'])
  })
})
