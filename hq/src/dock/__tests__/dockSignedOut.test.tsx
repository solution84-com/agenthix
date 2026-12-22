// @vitest-environment jsdom
/** Everything in the dock and its rail asks HQ about the person, so with nobody signed in none of it is drawn. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../RightRail', () => ({ RightRail: () => <nav>The rail</nav> }))
vi.mock('../DockChat', () => ({ DockChat: () => <p>The conversation</p> }))
vi.mock('../DockConversationList', () => ({ DockConversationList: () => <p>The list</p> }))
vi.mock('../DockContext', () => ({ useDock: () => ({ width: 'wide', position: 'collapsed', view: 'chat', open: null, draft: null }) }))

import { Dock } from '../Dock'

const show = (signedIn: boolean) => render(<MemoryRouter><Dock framed={false} signedIn={signedIn} /></MemoryRouter>)
afterEach(cleanup)

describe('the dock on a page with no shell', () => {
  it('is not drawn while nobody is signed in', () => {
    show(false)
    expect(screen.queryByTestId('dock')).toBeNull()
    expect(screen.queryByText('The rail')).toBeNull()
  })

  it('stays mounted for someone signed in, so the conversation is kept', () => {
    show(true)
    expect(screen.getByText('The conversation')).toBeTruthy()
    expect(screen.getByText('The rail')).toBeTruthy()
  })
})
