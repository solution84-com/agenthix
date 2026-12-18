// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ make: vi.fn(), navigate: vi.fn() }))
vi.mock('wasp/client/operations', () => ({ createSpace: 'createSpace', useAction: () => h.make }))
vi.mock('react-router', () => ({ useNavigate: () => h.navigate }))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'avery', displayName: 'Avery Chen', avatarUrl: null } }) }))
// The organisation's people, as the chooser lists them: enough of them that the list is long.
vi.mock('../PersonChooser', () => ({
  PersonChooser: ({ onPick }: { onPick: (p: { userId: string; name: string }) => void }) => (
    <ul aria-label="People">
      {['Priya', 'Sam', 'Alex', 'Dana', 'Jo', 'Robin', 'Lee', 'Mia', 'Noor'].map(n => (
        <li key={n}><button type="button" onClick={() => onPick({ userId: n.toLowerCase(), name: n })}>{n}</button></li>
      ))}
    </ul>
  ),
}))

import { NewSpaceDialog } from '../NewSpaceDialog'

afterEach(() => { cleanup(); h.make.mockReset(); h.navigate.mockReset() })

describe('New space (N9) on a short window @SC-2303', () => {
  it('keeps Cancel and Create space in the footer under the scrolling fields, and Create submits the form there', async () => {
    h.make.mockResolvedValue({ key: 'audit' })
    render(<NewSpaceDialog open onClose={vi.fn()} />)
    const footer = screen.getByTestId('modal-footer')
    const createButton = screen.getByRole('button', { name: 'Create space' })
    expect(footer.contains(createButton)).toBe(true)
    expect(footer.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(true)
    expect(footer.contains(screen.getByRole('list', { name: 'People' }))).toBe(false)
    expect(footer.contains(screen.getByLabelText('Name'))).toBe(false)

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Audit' } })
    // An admin picked by pressing a name in the list, with nothing typed in the search.
    fireEvent.click(screen.getByRole('button', { name: 'Priya' }))
    fireEvent.click(createButton)
    await waitFor(() => expect(h.make).toHaveBeenCalledWith({ name: 'Audit', key: 'audit', description: null, adminIds: ['avery', 'priya'] }))
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/spaces/audit'))
  })
  it('refuses a taken key under the key field, with no Try again, keeping what was typed; editing the key clears it @SC-2321 @SC-2303', async () => {
    h.make.mockRejectedValue(Object.assign(new Error('taken'), { statusCode: 409 }))
    render(<NewSpaceDialog open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Audit' } })
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Checks' } })
    fireEvent.click(screen.getByRole('button', { name: 'Priya' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create space' }))
    await screen.findByText('The key "audit" is already in use by another space. Choose a different key.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.queryByText('The space was not created')).toBeNull()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Audit')
    expect((screen.getByLabelText('Key') as HTMLInputElement).value).toBe('audit')
    expect((screen.getByLabelText('Description (optional)') as HTMLTextAreaElement).value).toBe('Checks')
    expect(screen.getByRole('list', { name: 'Chosen admins' }).textContent).toContain('Priya')
    expect((screen.getByRole('button', { name: 'Create space' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'audits' } })
    expect(screen.queryByText(/already in use/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Create space' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('starts with the person making it chosen as an admin, who may remove themselves; at least one admin is still needed, and it starts so again when reopened', async () => {
    h.make.mockResolvedValue({ key: 'audit' })
    const onClose = vi.fn()
    const { rerender } = render(<NewSpaceDialog open onClose={onClose} />)
    const create = () => screen.getByRole('button', { name: 'Create space' }) as HTMLButtonElement
    expect(screen.getByRole('list', { name: 'Chosen admins' }).textContent).toBe('Avery Chen (you)')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Audit' } })
    expect(create().disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Remove Avery Chen (you)' }))
    expect(screen.queryByRole('list', { name: 'Chosen admins' })).toBeNull()
    expect(screen.getByText('Choose at least one person to manage it.')).toBeTruthy()
    expect(create().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Sam' }))
    expect(create().disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    rerender(<NewSpaceDialog open={false} onClose={onClose} />)
    rerender(<NewSpaceDialog open onClose={onClose} />)
    expect(screen.getByRole('list', { name: 'Chosen admins' }).textContent).toBe('Avery Chen (you)')

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Audit' } })
    fireEvent.click(create())
    await waitFor(() => expect(h.make).toHaveBeenCalledWith({ name: 'Audit', key: 'audit', description: null, adminIds: ['avery'] }))
  })

  it('keeps today\'s handling, with Try again, for any other failure', async () => {
    h.make.mockRejectedValue(Object.assign(new Error('Something broke.'), { statusCode: 500, data: { message: 'Something broke.' } }))
    render(<NewSpaceDialog open onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Audit' } })
    fireEvent.click(screen.getByRole('button', { name: 'Priya' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create space' }))
    await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText(/already in use/)).toBeNull()
  })
})
