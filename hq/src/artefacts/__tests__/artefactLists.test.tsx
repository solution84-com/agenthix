// @vitest-environment jsdom
/**
 * The artefact screens around the view (artefacts spec section 6, 7 and 8, *Screens*; the reference's 02): the card in
 * the conversation, the conversation's artefacts from "Artefacts · n" with Recently deleted and Restore, a row's ⋯,
 * Copy to… (no folder until one is picked, a failure in the attention dialog, a taken name said), a project's
 * Artefacts tool and Your artefacts.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { artefact as atNoon } from './artefactFixture'

/** Published moments ago by the clock the screens read. */
const artefact = (over: Parameters<typeof atNoon>[0] = {}) => atNoon(over, new Date())

const h = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  errors: {} as Record<string, unknown>,
  refetch: vi.fn(),
  copyArtefactTo: vi.fn(),
  copyArtefactToProject: vi.fn(),
  deleteArtefact: vi.fn(),
  restoreArtefact: vi.fn(),
  openArtefact: vi.fn(),
  viewer: { target: null as unknown, open: vi.fn(), close: vi.fn(), openedHere: true },
}))
vi.mock('wasp/client/operations', () => ({
  getFeatures: 'getFeatures', getConversationArtefacts: 'getConversationArtefacts', getProjects: 'getProjects',
  getCopyPlaces: 'getCopyPlaces', getProjectArtefacts: 'getProjectArtefacts', getPlaceArtefacts: 'getPlaceArtefacts', getYourArtefacts: 'getYourArtefacts',
  listLocationFiles: 'listLocationFiles',
  openPlaceArtefact: vi.fn(), deletePlaceArtefact: vi.fn(), restorePlaceArtefact: vi.fn(), copyArtefactToProject: h.copyArtefactToProject,
  copyArtefactTo: h.copyArtefactTo, deleteArtefact: h.deleteArtefact, restoreArtefact: h.restoreArtefact, openArtefact: h.openArtefact,
  useQuery: (op: string, args: { subPath?: string } | undefined, opts?: { enabled?: boolean }) => {
    if (opts?.enabled === false) return { data: undefined, error: null, refetch: h.refetch, dataUpdatedAt: 0 }
    const key = op === 'listLocationFiles' ? `${op}:${args?.subPath ?? ''}` : op
    return { data: h.data[key], error: h.errors[key] ?? null, refetch: h.refetch, dataUpdatedAt: Date.now() }
  },
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u1' } }) }))
vi.mock('wasp/client/webSocket', () => ({ useSocket: () => ({ socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } }) }))
vi.mock('../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => h.viewer }))
vi.mock('@agenthix/ui/attention', async (real) => ({ ...(await real<object>()), retryRead: (fn: () => Promise<unknown>) => fn() }))

import { useArtefactsEntry } from '../components/ConversationArtefacts'
import { ArtefactsTool } from '../components/ArtefactsTool'
import { MAIN_GROUPS } from '../../shared/components/sidebar/mainNav'

const PAGE = artefact()
const GONE = artefact({ id: 'old', title: 'Old cart idea', state: 'deleted', deletedAt: new Date().toISOString(), goneAt: new Date(Date.now() + 30 * 86_400_000).toISOString() })

function Conversation({ mayChange = true }: { mayChange?: boolean }) {
  const entry = useArtefactsEntry('c1', mayChange)
  return (
    <div>
      {entry.item && <button type="button" onClick={entry.item.onOpen}>Artefacts · {entry.item.count}</button>}
      {entry.cards && <div data-testid="cards">{entry.cards.render([...entry.cards.views])}</div>}
      {entry.panel}
    </div>
  )
}

beforeEach(() => {
  h.data = {
    getConversationArtefacts: { artefacts: [PAGE], recentlyDeleted: [GONE] },
    getProjects: [{ id: 'p1', name: 'Storefront', key: 'SF', isMember: true, myRole: 'MEMBER' }],
    getCopyPlaces: { places: [{ ownerType: 'project', ownerId: 'p1', name: 'Storefront' }] },
    'listLocationFiles:': { entries: [{ name: 'designs', isDir: true }] }, 'listLocationFiles:designs': { entries: [] },
  }
  h.errors = {}
  h.viewer.target = null
  vi.clearAllMocks()
})
afterEach(cleanup)

describe("the conversation's artefacts @SC-2249 @SC-2251", () => {
  it('draws a card that opens the artefact from the conversation, and says Showing while it is open', () => {
    const { rerender } = render(<Conversation />)
    const card = screen.getByTestId('artefact-card')
    expect(card.textContent).toContain('Checkout')
    expect(card.textContent).toContain('Page · 3 files · updated just now')
    fireEvent.click(card)
    expect(h.viewer.open).toHaveBeenCalledWith({ kind: 'artefact', id: PAGE.id, from: { kind: 'conversation' } })
    h.viewer.target = { kind: 'artefact', id: PAGE.id, from: { kind: 'conversation' } }
    rerender(<Conversation />)
    expect(screen.getByTestId('artefact-card').textContent).toContain('Showing')
  })

  it('lists them from "Artefacts · n", Recently deleted folded with Restore', async () => {
    render(<Conversation />)
    fireEvent.click(screen.getByRole('button', { name: 'Artefacts · 1' }))
    const list = screen.getByRole('dialog', { name: 'Artefacts in this conversation' })
    expect(within(list).getByRole('button', { name: 'Open Checkout' })).toBeTruthy()
    fireEvent.click(within(list).getByRole('button', { name: /Recently deleted · 1/ }))
    expect(within(list).getByText('Deleted today · gone in 30 days')).toBeTruthy()
    h.restoreArtefact.mockResolvedValue(undefined)
    await act(async () => { fireEvent.click(within(list).getByRole('button', { name: 'Restore' })) })
    expect(h.restoreArtefact).toHaveBeenCalledWith({ artefactId: 'old' })
    expect(within(list).getByText('They go with the conversation. Copy to… makes a lasting copy in Files.')).toBeTruthy()
  })

  it("says in place when the list can't be read, with Try again", () => {
    h.data.getConversationArtefacts = undefined
    h.errors.getConversationArtefacts = new Error('HQ did not answer.')
    render(<Conversation />)
    fireEvent.click(screen.getByRole('button', { name: 'Artefacts · 0' }))
    expect(screen.getByText("The conversation's artefacts could not be read")).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it("a row's ⋯ deletes it, and a refused delete is said in the attention dialog with Try again", async () => {
    render(<Conversation />)
    fireEvent.click(screen.getByRole('button', { name: 'Artefacts · 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'More for Checkout' }))
    expect(screen.getByRole('menuitem', { name: /Open/ })).toBeTruthy()
    h.deleteArtefact.mockRejectedValueOnce(Object.assign(new Error('Deleting or restoring an artefact needs you to be able to post in its conversation. Nothing was changed.'), { statusCode: 403 }))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ })) })
    expect(screen.getByRole('dialog', { name: '“Checkout” was not deleted' })).toBeTruthy()
  })

  it('leaves Delete and Restore out for someone who may not post', () => {
    render(<Conversation mayChange={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Artefacts · 1' }))
    fireEvent.click(screen.getByRole('button', { name: /Recently deleted/ }))
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More for Checkout' }))
    expect(screen.queryByRole('menuitem', { name: /Delete/ })).toBeNull()
  })

  it('lists Your artefacts in the main places, after Your tasks', () => {
    const links = MAIN_GROUPS.flat().map(l => l.to)
    expect(links.indexOf('/artefacts')).toBe(links.indexOf('/tasks') + 1)
  })
})

describe('Copy to… for an artefact @SC-2250', () => {
  async function openCopy() {
    render(<Conversation />)
    fireEvent.click(screen.getByRole('button', { name: 'Artefacts · 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'More for Checkout' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Copy to/ }))
  }
  const pickDesigns = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Folder' }))
    fireEvent.click(within(screen.getByRole('list', { name: 'Folders' })).getByRole('button', { name: 'designs' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }))
  }

  it('names its files, waits for a folder, copies into a folder of its own in the place\'s Files and says a taken name', async () => {
    h.copyArtefactTo.mockResolvedValue({ folder: 'files/designs/Checkout (2)', files: [{ path: 'index.html', as: 'index.html' }, { path: 'style.css', as: 'style.css' }, { path: 'images/logo.png', as: 'images/logo.png' }] })
    await openCopy()
    expect(screen.getByRole('dialog', { name: 'Copy “Checkout” to…' })).toBeTruthy()
    expect(screen.getByText(/a new folder, “Checkout”, made in the folder you choose/)).toBeTruthy()
    expect(screen.getByText(/3 files: index.html, style.css, images\/logo.png/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Copy' }) as HTMLButtonElement).disabled).toBe(true)
    pickDesigns()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(h.copyArtefactTo).toHaveBeenCalledWith({ artefactId: PAGE.id, place: { type: 'project', id: 'p1' }, folder: 'files/designs' })
    expect(screen.getByRole('status').textContent).toBe('Copied to Storefront › Files › designs › Checkout (2). “Checkout” was already there, so the folder is “Checkout (2)”.')
  })

  it("says a refused copy in the attention dialog in the server's words, with Try again only where it can help", async () => {
    h.copyArtefactTo.mockRejectedValueOnce(Object.assign(new Error('This came from another place; copy it there, or share it first. Nothing was copied.'), { statusCode: 403 }))
    await openCopy()
    pickDesigns()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(screen.getByRole('dialog', { name: '“Checkout” was not copied to Storefront' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    h.copyArtefactTo.mockRejectedValueOnce(new Error('Failed to fetch'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it("keeps it as one of the project's own artefacts, with no folder to choose", async () => {
    h.copyArtefactToProject.mockResolvedValue({ artefactId: 'own1' })
    await openCopy()
    fireEvent.change(screen.getByLabelText('Copy it into'), { target: { value: 'artefacts' } })
    expect(screen.queryByRole('button', { name: 'Folder' })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy' })) })
    expect(h.copyArtefactToProject).toHaveBeenCalledWith({ artefactId: PAGE.id, projectId: 'p1' })
    expect(h.copyArtefactTo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(h.viewer.open).toHaveBeenCalledWith({ kind: 'placeArtefact', id: 'own1', from: { kind: 'page' } })
  })

  it('says why before the press when it came from several places', async () => {
    h.data.getConversationArtefacts = { artefacts: [artefact({ copyTo: { none: ['project:p1', 'project:p2'] } })], recentlyDeleted: [] }
    await openCopy()
    expect(screen.getByRole('dialog', { name: '“Checkout” can\'t be copied' })).toBeTruthy()
  })
})

describe("a project's Artefacts tool @SC-2251", () => {
  it('groups them by when they changed, each naming its conversation, and opens one with the chat closed', () => {
    h.data.getProjectArtefacts = { artefacts: [{ ...PAGE, conversationTitle: 'Launch plan', taskId: null }] }
    render(<ArtefactsTool projectId="p1" />)
    expect(screen.getByRole('region', { name: 'Today' })).toBeTruthy()
    expect(screen.getByText('Page · Conversation “Launch plan” · updated just now')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open Checkout' }))
    expect(h.viewer.open).toHaveBeenCalledWith({ kind: 'artefact', id: PAGE.id, from: { kind: 'page' } })
  })

  it("says in place when they can't be read, and what will be here when there are none", () => {
    h.errors.getProjectArtefacts = new Error('HQ did not answer.')
    render(<ArtefactsTool projectId="p1" />)
    expect(screen.getByText('The artefacts could not be read')).toBeTruthy()
    cleanup()
    h.errors = {}
    h.data.getProjectArtefacts = { artefacts: [] }
    render(<ArtefactsTool projectId="p1" />)
    expect(screen.getByText(/Nothing yet/)).toBeTruthy()
  })
})
