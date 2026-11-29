// @vitest-environment jsdom
/** Where the conversation's title is shown: in its own header, but for where a top bar above already shows it. */
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ConversationHeader, TitleInTopBar } from '../ConversationHeader'

afterEach(cleanup)

describe('the conversation header\'s title', () => {
  it('leaves the title to the top bar below lg on a page, which shows it there', () => {
    render(<ConversationHeader title="Checkout redesign" avatar={null} line="Storefront" tools={null} />)
    expect(screen.getByTestId('conversation-header-title').className).toContain('max-lg:hidden')
  })

  it('shows the title at every width where nothing above shows it (the dock beside or over the page)', () => {
    render(<TitleInTopBar.Provider value={false}><ConversationHeader title="Checkout redesign" avatar={null} line="Storefront" tools={null} /></TitleInTopBar.Provider>)
    const title = screen.getByTestId('conversation-header-title')
    expect(title.textContent).toBe('Checkout redesign')
    expect(title.className).not.toContain('max-lg:hidden')
  })
})
