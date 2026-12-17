// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'

vi.mock('../../conversations/components/NewConversationsList', () => ({ NewConversationsList: () => null }))
vi.mock('../components/ChatLoading', () => ({ ChatLoading: () => null }))
vi.mock('../../dock/DockContext', async (orig) => ({ ...(await orig<typeof import('../../dock/DockContext')>()), useDock: () => null }))

import { ChatPage } from '../pages/ChatPage'

describe('ChatPage @SC-2533', () => {
  it('sends a tool address to that section of your space', () => {
    render(
      <MemoryRouter initialEntries={['/chat?tool=agents']}>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="*" element={<span>moved on</span>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('moved on')).toBeTruthy()
  })

  it('without a chat panel (a page drawn alone) waits, going nowhere', () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="*" element={<span>moved on</span>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.queryByText('moved on')).toBeNull()
  })
})
