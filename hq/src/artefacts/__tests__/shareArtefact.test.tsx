// @vitest-environment jsdom
/**
 * Sharing an artefact on screen (artefacts spec section 9; mock-up 04, its artefact state): *Share…* on a channel
 * artefact's card and nowhere for the main conversation's; the preview naming every file in one line and the file the
 * page does not show; a share that failed keeping the dialog with the reason; and the share's message drawing the
 * snapshot's card.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ArtefactSharePreview } from '@agenthix/core'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { artefact } from './artefactFixture'

const h = vi.hoisted(() => ({
  share: vi.fn(),
  preview: { data: undefined as unknown, error: null as unknown, refetch: vi.fn() },
  artefacts: { artefacts: [] as unknown[], recentlyDeleted: [] as unknown[] },
  open: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  shareConversationArtefact: (a: unknown) => h.share(a),
  getArtefactSharePreview: 'getArtefactSharePreview',
  getConversationHeader: 'getConversationHeader',
  getConversationArtefacts: 'getConversationArtefacts',
  useQuery: (q: string) => q === 'getArtefactSharePreview' ? h.preview
    : q === 'getConversationHeader' ? { data: { home: { kind: 'project', projectId: 'p1', name: 'Storefront' }, others: [{ kind: 'agent', id: 'k', name: 'Kernel' }] } }
    : q === 'getConversationArtefacts' ? { data: h.artefacts, refetch: vi.fn() } : { data: undefined },
}))
vi.mock('../hooks/useArtefactEvents', () => ({ useArtefactEvents: () => {} }))
vi.mock('../../storage/pages/viewer/useFileViewer', () => ({ useFileViewer: () => ({ target: null, open: h.open }) }))

import { ShareArtefactDialog } from '../components/ShareArtefactDialog'
import { ArtefactCardWithShare } from '../components/ArtefactCardWithShare'
import { SharedMessage } from '../../conversations/components/parts/SharedMessage'
import { PartsContext, type PartsState } from '../../conversations/components/parts/useConversationParts'
import { filesLine, notShownLine } from '../shareWords'

const PREVIEW: ArtefactSharePreview = {
  title: 'Refunds by device', kind: 'page', updatedAt: '2026-11-27T10:27:00.000Z', madeByAgentId: 'k', from: { kind: 'project', name: 'Payments' },
  files: ['index.html', 'style.css', 'data.json', 'old-draft.png'].map(path => ({ path, size: 10 })), notShown: ['old-draft.png'],
  cannotAccess: [{ personId: 'mia', name: 'Mia' }, { personId: 'scout', name: 'Scout' }], previewKey: 'k1',
}

beforeEach(() => {
  h.share.mockReset().mockResolvedValue({ messageId: 'x', seq: 1, duplicate: false, artefactId: 'snap' })
  h.preview.data = PREVIEW
  h.preview.error = null
  h.preview.refetch.mockReset()
  h.artefacts = { artefacts: [], recentlyDeleted: [] }
})
afterEach(cleanup)

describe('the words @SC-2283', () => {
  it('name every file in one line, and the files the page does not show', () => {
    expect(filesLine(PREVIEW.files)).toEqual({ lead: 'Shares all 4 files:', names: 'index.html, style.css, data.json, old-draft.png' })
    expect(filesLine([{ path: 'flow.mmd' }]).lead).toBe('Shares its one file:')
    expect(notShownLine(['old-draft.png'])).toBe('old-draft.png isn’t shown by the page, but it is shared too.')
    expect(notShownLine([])).toBeNull()
  })
})

describe("an artefact's Share…", () => {
  it('is beside the card of a channel\'s artefact, and not on one of the main conversation', () => {
    const onShare = vi.fn()
    render(<ArtefactCardWithShare view={artefact({ channelId: 'ch-pay' })} showing={false} onOpen={() => {}} onShare={onShare} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share Checkout…' }))
    expect(onShare).toHaveBeenCalledOnce()
    cleanup()
    render(<ArtefactCardWithShare view={artefact()} showing={false} onOpen={() => {}} onShare={onShare} />)
    expect(screen.queryByText('Share…')).toBeNull()
  })

  it('previews the artefact, every file in one line, the file the page does not show and who cannot see it now, then shares it', async () => {
    const onClose = vi.fn()
    render(<ShareArtefactDialog conversationId="c1" artefactId="page" onClose={onClose} />)
    expect(screen.getByText('Share from Payments to Storefront')).toBeTruthy()
    expect(screen.getByText(/Page · updated .* · by Kernel in Payments/)).toBeTruthy()
    expect(screen.getByTestId('artefact-share-files').textContent).toBe('Shares all 4 files: index.html, style.css, data.json, old-draft.png')
    expect(screen.getByTestId('artefact-share-not-shown').textContent).toMatch(/old-draft.png isn’t shown by the page/)
    expect(screen.getByText(/including Mia and Scout, who can't access Payments/)).toBeTruthy()
    expect(screen.getByText(/Later changes in Payments don’t follow it; sharing again replaces it\./)).toBeTruthy()
    expect(screen.queryByText('Edit first')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(h.share).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'c1', artefactId: 'page', previewKey: 'k1' }))
  })

  it('a share that failed keeps the dialog with the reason, and reads the preview again when it changed', async () => {
    const onClose = vi.fn()
    h.share.mockRejectedValue(Object.assign(new Error('Who can see this has changed since the preview. Look at it again. Nothing was shared.'), { statusCode: 409 }))
    render(<ShareArtefactDialog conversationId="c1" artefactId="page" onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    expect((await screen.findByTestId('share-problem')).textContent).toMatch(/^Nothing was shared: /)
    expect(onClose).not.toHaveBeenCalled()
    expect(h.preview.refetch).toHaveBeenCalled()
  })
})

describe('the share in the main conversation', () => {
  const parts = { conversationId: 'c1', myId: 'mia', nameOf: (id: string) => (id === 'sam' ? 'Sam' : 'A teammate') } as unknown as PartsState
  const shared = {
    id: 'm1', seq: 1, kind: 'TEXT', role: 'PERSON', authorId: 'sam', createdAt: '2026-11-27T10:31:00.000Z',
    body: { text: 'Refunds by device', sharedFrom: { kind: 'project', name: 'Payments' }, sharedArtefact: 'snap' },
  } as unknown as Extract<ConversationMessageView, { kind: 'TEXT' }>

  it('names the sharer and where it came from, over the snapshot\'s card, which opens it', () => {
    h.artefacts = { artefacts: [artefact({ id: 'snap', title: 'Refunds by device' })], recentlyDeleted: [] }
    render(<PartsContext.Provider value={parts}><SharedMessage message={shared} from={{ kind: 'project', name: 'Payments' }} /></PartsContext.Provider>)
    expect(screen.getByText('shared from Payments')).toBeTruthy()
    fireEvent.click(screen.getByTestId('artefact-card'))
    expect(h.open).toHaveBeenCalledWith({ kind: 'artefact', id: 'snap', from: { kind: 'conversation' } })
  })

  it('shows its words while the snapshot is not listed', () => {
    render(<PartsContext.Provider value={parts}><SharedMessage message={shared} from={{ kind: 'project', name: 'Payments' }} /></PartsContext.Provider>)
    expect(screen.queryByTestId('artefact-card')).toBeNull()
    expect(screen.getByText('Refunds by device')).toBeTruthy()
  })
})
