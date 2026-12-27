// @vitest-environment jsdom
/** A project's own artefacts in its list, and the status update's page: what they say, and each press. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>, errors: {} as Record<string, unknown>, readAt: 0,
  open: vi.fn(), remove: vi.fn(), restore: vi.fn(), viewer: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getPlaceArtefact: 'getPlaceArtefact', getStatusUpdate: 'getStatusUpdate', openArtefact: vi.fn(),
  openPlaceArtefact: h.open, deletePlaceArtefact: h.remove, restorePlaceArtefact: h.restore,
  getProjects: 'getProjects', getCopyPlaces: 'getCopyPlaces',
  useQuery: (op: string) => ({ data: h.data[op], error: h.errors[op] ?? null, refetch: vi.fn(), dataUpdatedAt: h.readAt || Date.now() }),
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => ({ open: h.viewer }) }))
// Its own test: statusRoutineScreen.test.tsx.
vi.mock('../components/StatusRoutine', () => ({ StatusRoutine: ({ written }: { written: boolean }) => <p>{written ? 'routine line' : 'no update yet'}</p> }))
vi.mock('../../artefacts/components/ArtefactBody', () => ({
  ArtefactBody: ({ answer, onRestore }: { answer?: { state: string }; onRestore?: () => void }) => (
    <div>body {answer?.state}{onRestore && answer?.state === 'deleted' && <button onClick={onRestore}>Restore</button>}</div>
  ),
}))

import { ProjectOwnArtefacts } from '../components/ProjectOwnArtefacts'
import { PlaceArtefactViewer } from '../components/PlaceArtefactViewer'
import { StatusUpdateTool } from '../components/StatusUpdateTool'

const view = (over: object = {}) => ({
  id: 'a1', title: 'Launch board', kind: 'page', entry: 'index.html', files: [{ path: 'index.html', size: 10 }], state: 'shown',
  writtenBy: 'Claude Code, for you', updatedAt: new Date().toISOString(), version: 'v1', deletedAt: null, goneAt: null,
  projectId: 'p1', isStatus: false, mayChange: true, ...over,
})
const own = (over: object = {}) => ({ data: { artefacts: [view()], recentlyDeleted: [], mayChange: true, ...over }, error: null, refetch: vi.fn(), dataUpdatedAt: Date.now() }) as never

beforeEach(() => {
  h.data = {}; h.errors = {}; h.readAt = 0
  h.open.mockResolvedValue({ state: 'ready', path: 'index.html', link: 'https://files.test/x', expiresAt: '' })
  h.remove.mockResolvedValue(undefined); h.restore.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe("a project's own artefacts @SC-2666", () => {
  it('name who wrote each, open one, and delete it only once asked', async () => {
    render(<ProjectOwnArtefacts query={own()} />)
    expect(screen.getByText('Page · updated just now by Claude Code, for you')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open Launch board' }))
    expect(h.viewer).toHaveBeenCalledWith({ kind: 'placeArtefact', id: 'a1', from: { kind: 'page' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete Launch board' }))
    expect(h.remove).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' })) })
    expect(h.remove).toHaveBeenCalledWith({ artefactId: 'a1' })
  })

  it('keep the deleted ones apart, and restore one', async () => {
    const gone = view({ state: 'deleted', deletedAt: new Date().toISOString(), goneAt: new Date(Date.now() + 30 * 86_400_000).toISOString() })
    render(<ProjectOwnArtefacts query={own({ artefacts: [], recentlyDeleted: [gone] })} />)
    expect(screen.getByText('None yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recently deleted · 1' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Restore/ })) })
    expect(h.restore).toHaveBeenCalledWith({ artefactId: 'a1' })
  })

  it('offer nothing to change in a closed project', () => {
    render(<ProjectOwnArtefacts query={own({ mayChange: false })} />)
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
  })
})

describe('the full-screen view @SC-2666', () => {
  it('says who wrote it, and has no chat and no comments', async () => {
    h.data.getPlaceArtefact = view()
    render(<PlaceArtefactViewer target={{ kind: 'placeArtefact', id: 'a1', from: { kind: 'page' } }} phone={false} onClose={vi.fn()} onShow={vi.fn()} />)
    expect(await screen.findByText('body ready')).toBeTruthy()
    expect(screen.getByText('Updated just now by Claude Code, for you')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Chat|Comments/ })).toBeNull()
    expect(h.open).toHaveBeenCalledTimes(1)
  })

  it('says it may be gone when it is not theirs to see', () => {
    h.errors.getPlaceArtefact = Object.assign(new Error('Artefact not found'), { statusCode: 404 })
    render(<PlaceArtefactViewer target={{ kind: 'placeArtefact', id: 'x', from: { kind: 'page' } }} phone onClose={vi.fn()} onShow={vi.fn()} />)
    expect(screen.getByText(/It may be gone, or you can't see it/)).toBeTruthy()
  })
})

describe('the status update @SC-2666', () => {
  it('leaves the page to its routine until one is written', () => {
    h.data.getStatusUpdate = { status: null, mayChange: true }
    render(<StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />)
    expect(screen.getByText('no update yet')).toBeTruthy()
    expect(screen.getByText('For everyone who works in this project')).toBeTruthy()
    cleanup()
    render(<StatusUpdateTool place={{ key: null }} agentsSection="agents" />)
    expect(screen.getByText('Across your projects. Only you see it')).toBeTruthy()
  })

  it('draws it with who updated it, and opens it full screen', async () => {
    h.data.getStatusUpdate = { status: view({ isStatus: true, title: 'Status update' }), mayChange: true }
    render(<StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />)
    expect(await screen.findByText('body ready')).toBeTruthy()
    expect(screen.getByText('Updated just now by Claude Code, for you. For everyone who works in this project')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(h.viewer).toHaveBeenCalledWith({ kind: 'placeArtefact', id: 'a1', from: { kind: 'page' } })
  })

  it('offers a deleted one back', async () => {
    h.open.mockResolvedValue({ state: 'deleted' })
    h.data.getStatusUpdate = { status: view({ state: 'deleted' }), mayChange: true }
    render(<StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />)
    await waitFor(() => expect(screen.getByRole('button', { name: /^Restore/ })).toBeTruthy())
    expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull()
  })
  it('says once, beside its name, that it is not up to date', async () => {
    h.data.getStatusUpdate = { status: view({ isStatus: true }), mayChange: true }
    h.errors.getStatusUpdate = new Error('no answer')
    h.readAt = Date.now() - 600_000
    render(<StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />)
    await waitFor(() => expect(screen.getAllByText(/Not up to date/)).toHaveLength(1))
    expect(screen.getByRole('heading', { name: 'Status update' }).parentElement?.textContent).toMatch(/Not up to date/)
  })

  it('gives the focus to its heading when the pressed button goes', async () => {
    h.open.mockResolvedValue({ state: 'deleted' })
    h.data.getStatusUpdate = { status: view({ state: 'deleted' }), mayChange: true }
    const page = <StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />
    const { rerender } = render(page)
    const button = await screen.findByRole('button', { name: /^Restore/ })
    button.focus()
    fireEvent.click(button)
    h.data.getStatusUpdate = { status: null, mayChange: true }
    rerender(<StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />)
    rerender(<StatusUpdateTool projectId="p1" place={{ key: 'P' }} agentsSection="members" />)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Status update' })))
  })
})
