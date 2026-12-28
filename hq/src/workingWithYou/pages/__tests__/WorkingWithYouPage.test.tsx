// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

const h = vi.hoisted(() => ({ save: vi.fn(), refetch: vi.fn(), data: { aroundWhen: '9 to 5', aroundWhenChangedAt: null, howToWork: null, howToWorkChangedAt: null, told: null } as Record<string, unknown> }))
vi.mock('wasp/client/operations', () => ({
  getWorkingWithYou: 'get', saveWorkingWithYou: h.save,
  useQuery: () => ({ data: h.data, isLoading: false, error: null, refetch: h.refetch, dataUpdatedAt: Date.now() }),
}))
vi.mock('../../../settings/pages/SettingsSubpage', () => ({ SettingsSubpage: ({ children }: { children: ReactNode }) => <>{children}</> }))

import { setCommentDraft } from '../../../projects/commentDraft'
import { WorkingWithYouPage } from '../WorkingWithYouPage'

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Change: When you’re around' }))
const box = () => screen.getByRole('textbox') as HTMLTextAreaElement
const type = (value: string) => fireEvent.change(box(), { target: { value } })
afterEach(() => { cleanup(); vi.clearAllMocks(); setCommentDraft('working-with-you:aroundWhen', ''); h.data = { ...h.data, aroundWhen: '9 to 5' } })

describe('Working with you @SC-2671', () => {
  it('keeps what is being written while the person looks elsewhere', () => {
    const { unmount } = render(<WorkingWithYouPage />)
    open()
    type('9 to 6')
    unmount()
    render(<WorkingWithYouPage />)
    expect(box().value).toBe('9 to 6')
  })

  it('shows what it says now when it was changed elsewhere, and replaces that only when told to', async () => {
    const { rerender } = render(<WorkingWithYouPage />)
    open()
    type('9 to 6')
    h.data = { ...h.data, aroundWhen: 'Away until May' }
    rerender(<WorkingWithYouPage />)
    expect(screen.getByText('Away until May')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    h.save.mockResolvedValue({})
    fireEvent.click(screen.getByRole('button', { name: 'Save mine instead' }))
    await waitFor(() => expect(h.save).toHaveBeenCalledWith({ aroundWhen: '9 to 6', from: { aroundWhen: 'Away until May' } }))
  })

  it('refused because it was changed elsewhere, leaves the keyboard at what it says now; its own lost save is no such change', async () => {
    h.save.mockRejectedValue(Object.assign(new Error('x'), { statusCode: 409, data: { message: 'It was changed somewhere else.' } }))
    const { rerender } = render(<WorkingWithYouPage />)
    open()
    type('9 to 6')
    screen.getByRole('button', { name: 'Save' }).focus()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('It was not saved')
    h.data = { ...h.data, aroundWhen: 'Away until May' }
    rerender(<WorkingWithYouPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Away until May'))
    h.data = { ...h.data, aroundWhen: '9 to 6' }
    rerender(<WorkingWithYouPage />)
    expect(screen.queryByText(/changed somewhere else/)).toBeNull()
  })

  it('says how much too long it is instead of cutting it', () => {
    render(<WorkingWithYouPage />)
    open()
    type('x'.repeat(640))
    expect(screen.getByText('That is 40 characters too long. There is room for 600.')).toBeTruthy()
    expect(box().value).toHaveLength(640)
  })
})
