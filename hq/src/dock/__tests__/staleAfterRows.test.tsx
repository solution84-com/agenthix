// @vitest-environment jsdom
/** The "Not up to date" line is after the last row, so it never moves a row the person is reaching for. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { fake, resetFake, row, setInbox } from './dockFakes'

vi.mock('../../conversations/hooks/useProjectConversations', async () => (await import('./dockFakes')).projectConversationsModule)
vi.mock('../useConversationInbox', () => ({
  useConversationInbox: () => ({ inbox: fake.inbox, loaded: true, stale: <p data-testid="stale">Not up to date</p> }),
}))
vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => <i /> }))
vi.mock('../DockPlacePicker', () => ({ DockPlacePicker: () => null }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: undefined }) }))
vi.mock('wasp/client/operations', () => ({ getProjects: 'getProjects', useQuery: () => ({ data: undefined }), useAction: (fn: unknown) => fn, archiveConversation: async () => undefined, markConversationRead: async () => undefined, reopenConversation: async () => undefined }))

import { DockConversationList } from '../DockConversationList'

beforeEach(() => { resetFake(); setInbox([row('c1'), row('c2')]) })
afterEach(cleanup)

const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('the dock\'s lists of conversations @SC-1004 @SC-1930', () => {
  it('put the stale line after the last row', () => {
    render(<MemoryRouter><DockConversationList visible openId={null} maximised={false} onChoose={() => {}} onNew={() => {}} /></MemoryRouter>)
    const rows = screen.getAllByTestId('inbox-row')
    expect(after(rows[rows.length - 1]!, screen.getByTestId('stale'))).toBe(true)
  })
})
