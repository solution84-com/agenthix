// @vitest-environment jsdom
// New project, continued from NewProjectDialog.test.tsx: where a project runs (its sites), its key, the server's
// refusals and failures, loading, and its footer.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'

vi.mock('wasp/client/operations', () => import('./newProjectFakes').then((m) => m.operations))
vi.mock('react-router', () => import('./newProjectFakes').then((m) => m.router))

import { NewProjectDialog } from '../NewProjectDialog'
import { h, SPACES, TWO_SITES, setup, name, create, space, resetFakes } from './newProjectFakes'

function show(spaceId?: string, onClose = vi.fn()) {
  render(<NewProjectDialog open onClose={onClose} spaceId={spaceId} />)
  return onClose
}

beforeEach(resetFakes)
afterEach(cleanup)

describe('New project, in a space (N14) @SC-2307', () => {
  it("with one site, says where it runs rather than offering a choice, tagged HQ's site once, and sends no site (N14)", async () => {
    show('fin')
    const site = screen.getByLabelText('Where it runs')
    expect(site.tagName).toBe('OUTPUT')
    expect(site.textContent).toBe("fernhill-hq · HQ's site")
    name('Finance operations')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalled())
    expect(h.shared.mock.calls[0][0]).not.toHaveProperty('siteId')
  })

  it("gives a team project's name no example that may be a project already", () => {
    show('fin')
    expect(screen.getByLabelText('Name').getAttribute('placeholder')).toBeNull()
  })

  it("with two sites, shows the space's default chosen and sends no site unless one is picked", async () => {
    setup({ sites: TWO_SITES, spaceDefault: 'r2' })
    show('fin')
    expect(h.spaceArgs).toContainEqual({ key: 'finance' })
    const site = screen.getByLabelText('Where it runs') as HTMLSelectElement
    expect(site.value).toBe('s2')
    expect(screen.getByText("build-box · Finance's default")).toBeTruthy()
    name('Finance operations')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalled())
    expect(h.shared.mock.calls[0][0]).not.toHaveProperty('siteId')
    fireEvent.change(site, { target: { value: 's1' } })
  })

  it('sends a site the person picked', async () => {
    setup({ sites: TWO_SITES })
    show('fin')
    fireEvent.change(screen.getByLabelText('Where it runs'), { target: { value: 's2' } })
    name('Finance operations')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ siteId: 's2' })))
  })

  it('lets the key follow the name until the person types in it, and sends only a typed key', async () => {
    show('fin')
    const key = screen.getByLabelText('Key') as HTMLInputElement
    name('Website')
    expect(key.value).not.toBe('')
    fireEvent.change(key, { target: { value: 'qrs' } })
    name('Website redesign')
    expect(key.value).toBe('QRS')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ key: 'QRS' })))
  })

  it("says the server's refusal, naming who holds the right, in a dialog with no Try again (a final answer), and keeps the form @SC-2321", async () => {
    h.shared.mockRejectedValueOnce(Object.assign(new Error("Only Finance's admins create its projects. Ask Sam or Priya. Nothing was changed."), { statusCode: 403 }))
    show('fin')
    name('Finance operations')
    create()
    expect((await screen.findByTestId('attention-text')).textContent).toContain('Ask Sam or Priya')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Finance operations')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('opened from nowhere, a space hq refuses at Create stays chosen with its reason, never swapped for another (N14a) @SC-2321', async () => {
    h.shared.mockImplementationOnce(async () => {
      // The person stopped administering Finance while the dialog was open: the spaces read again says so.
      h.q.getSpaces = { data: SPACES.map(r => (r.id === 'fin' ? { ...r, myRole: 'MEMBER', admins: [{ name: 'Sam' }] } : r)) }
      throw Object.assign(new Error("Only Finance's admins create its projects. Ask Sam. Nothing was changed."), { statusCode: 403 })
    })
    show()
    expect(space().value).toBe('fin')
    name('Finance operations')
    create()
    await screen.findByTestId('attention-text')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(space().value).toBe('')
    expect(space().selectedOptions[0].text).toBe('Finance')
    expect(screen.getByText("Only Finance's admins create its projects. Ask Sam.", { selector: 'p' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create project' }).getAttribute('aria-disabled')).toBe('true')
    expect(h.shared).toHaveBeenCalledTimes(1)
  })

  it('says a failure that may pass with Try again, which makes it @SC-2321', async () => {
    h.shared.mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { statusCode: 503 }))
    show('fin')
    name('Finance operations')
    create()
    await screen.findByTestId('attention-text')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(h.shared).toHaveBeenCalledTimes(2))
    expect(h.navigate).toHaveBeenCalledWith('/projects/FINOPS')
  })

  it('while the spaces load, the space says Loading and Create waits', () => {
    h.q.getSpaces = { data: undefined, isLoading: true }
    show('fin')
    expect(space().disabled).toBe(true)
    name('Finance operations')
    expect((screen.getByRole('button', { name: 'Create project' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('opened from Your space (by the flag or by its id), starts on a personal project: no access choice, never joinable', async () => {
    render(<NewProjectDialog open onClose={vi.fn()} yourSpace />)
    expect(space().value).toBe('me')
    expect(screen.queryByText('Who can see its tasks')).toBeNull()
    name('Conference talk')
    create()
    await waitFor(() => expect(h.personal).toHaveBeenCalledWith({ name: 'Conference talk', description: undefined }))
    cleanup()
    show('me')
    expect(space().value).toBe('me')
  })

  it('keeps Cancel and Create project in the footer under the scrolling fields, and Create submits the form there', async () => {
    show('fin')
    const footer = screen.getByTestId('modal-footer')
    const createButton = screen.getByRole('button', { name: 'Create project' })
    expect(footer.contains(createButton)).toBe(true)
    expect(footer.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(true)
    expect(footer.contains(screen.getByLabelText('Name'))).toBe(false)
    name('Vendor review')
    create()
    await waitFor(() => expect(h.shared).toHaveBeenCalledWith(expect.objectContaining({ name: 'Vendor review', spaceId: 'fin' })))
  })

  it('draws nothing while closed', () => {
    render(<NewProjectDialog open={false} onClose={vi.fn()} />)
    expect(screen.queryByText('New project')).toBeNull()
  })
})
