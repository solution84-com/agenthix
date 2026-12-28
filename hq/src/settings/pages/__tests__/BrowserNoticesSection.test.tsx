// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ on: vi.fn() }))
vi.mock('../../../notifications/browserNotices', () => ({ turnNoticesOn: h.on, turnNoticesOff: vi.fn() }))
vi.mock('../../../notifications/useBrowserNotices', () => ({ useNoticesState: () => 'off' }))

import { BrowserNoticesSection } from '../BrowserNoticesSection'

afterEach(cleanup)

it('says that notices are not on when the browser’s question was closed unanswered @SC-2656', async () => {
  h.on.mockResolvedValue('unasked')
  render(<BrowserNoticesSection />)
  fireEvent.click(screen.getByRole('switch', { name: 'New questions' }))
  expect(await screen.findByText('Notices are not on')).toBeTruthy()
})
