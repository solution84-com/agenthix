// @vitest-environment jsdom
/**
 * Applying a workforce template that makes projects asks which space they go in, as New project does (spaces screens
 * N14; owner's walk, 4 Dec): the team spaces the person administers, General first, never a person space; one is said
 * as text; none is said before anything is made; a space hq refuses on apply is said under the field.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'

const h = vi.hoisted(() => ({
  reads: {} as Record<string, unknown>, apply: vi.fn(), confirm: vi.fn(), refetchSpaces: vi.fn(),
}))
vi.mock('wasp/client/operations', () => ({
  getWorkforceTemplate: 'getWorkforceTemplate', getExistingAgentHandles: 'getExistingAgentHandles', getWorkforceReviewTask: 'getWorkforceReviewTask',
  getSpaces: 'getSpaces', getUserSettings: 'getUserSettings', applyWorkforceTemplate: 'apply', confirmWorkforceTemplate: 'confirm', saveWorkforceDraft: 'save',
  useQuery: (name: string) => h.reads[name] ?? { data: undefined, refetch: vi.fn() },
  useAction: (name: string) => (name === 'apply' ? h.apply : name === 'confirm' ? h.confirm : vi.fn()),
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

import { WorkforceReviewPage } from '../WorkforceReviewPage'
import { templateSpaces } from '../templateSpaces'

const SPACES = [
  { id: 'me', key: 'person-u1', name: 'Dana', kind: 'PERSON', myRole: null },
  { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM', myRole: 'ADMIN' },
  { id: 'shop', key: 'shop', name: 'Shop', kind: 'TEAM', myRole: 'MEMBER', admins: [{ name: 'Alex' }] },
  { id: 'lead', key: 'leadership', name: 'Leadership', kind: 'TEAM', myRole: null },
  { id: 'ops', key: 'operations', name: 'Operations', kind: 'TEAM', myRole: 'ADMIN' },
  { id: 'gen', key: 'general', name: 'General', kind: 'TEAM', myRole: 'ADMIN', admins: [{ name: 'Sam' }] },
]
const asMember = (ids: string[]) => SPACES.map(r => (ids.includes(r.id) ? { ...r, myRole: 'MEMBER' } : r))
const LEDGER = { name: 'Ledger', types: [], fields: [] }

function setup(o: { spaces?: unknown[]; projects?: unknown[] } = {}) {
  h.reads = {
    getWorkforceTemplate: { data: { id: 't1', name: 'Finance crew', description: 'A crew.', content: { teams: [], projects: o.projects ?? [LEDGER] } }, isLoading: false, refetch: vi.fn() },
    getExistingAgentHandles: { data: [], refetch: vi.fn() },
    getSpaces: { data: o.spaces ?? SPACES, refetch: h.refetchSpaces },
  }
}
const show = (url = '/r?templateId=t1') =>
  render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/r" element={<WorkforceReviewPage />} /><Route path="/org" element={<p>Org</p>} /></Routes></MemoryRouter>)
const space = () => screen.getByLabelText('Space') as HTMLSelectElement
const apply = (name = 'Apply Template') => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  h.apply.mockReset().mockResolvedValue({ agentCount: 0, teamCount: 0, projectCount: 1, missingSkills: [] })
  h.confirm.mockReset().mockResolvedValue({ agentCount: 0, teamCount: 0, projectCount: 1, missingSkills: [] })
  h.refetchSpaces.mockReset()
  setup()
})
afterEach(cleanup)

describe("which space a template's projects go in (N14, owner's walk 4 Dec) @SC-2323", () => {
  it('offers the team spaces the person administers, General first, never a person space or one they are only in', () => {
    expect(templateSpaces(SPACES as never).map(c => c.name)).toEqual(['General', 'Finance', 'Operations'])
    show()
    expect([...space().options].map(o => o.text)).toEqual(['General', 'Finance', 'Operations'])
    expect(space().value).toBe('gen')
  })

  it('offers the first space by name when the person is not General\'s admin', () => {
    setup({ spaces: asMember(['gen']) })
    show()
    expect([...space().options].map(o => o.text)).toEqual(['Finance', 'Operations'])
  })

  it('sends the space chosen when applying', async () => {
    show()
    fireEvent.change(space(), { target: { value: 'fin' } })
    apply()
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ templateId: 't1', spaceId: 'fin' })))
  })

  it('confirming an agent\'s proposal asks the same, and sends it', async () => {
    h.reads = { ...h.reads, getWorkforceReviewTask: { data: { applicationData: { templateId: 't1' } }, refetch: vi.fn() } }
    show('/r?templateId=t1&taskId=task1')
    fireEvent.change(space(), { target: { value: 'ops' } })
    apply('Confirm & Apply')
    await waitFor(() => expect(h.confirm).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'task1', spaceId: 'ops' })))
  })

  it('with one space to put them in, says it as text, not a choice', async () => {
    setup({ spaces: asMember(['gen', 'ops']) })
    show()
    const one = screen.getByLabelText('Space')
    expect(one.tagName).toBe('OUTPUT')
    expect(one.textContent).toBe('Finance')
    apply()
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ spaceId: 'fin' })))
  })

  it("with no team space, says so with whom to ask before anything is made, and Apply makes nothing", async () => {
    setup({ spaces: asMember(['gen', 'fin', 'ops']) })
    show()
    const words = "Its projects go in a team space you administer, and you administer none. Only General's admins create its projects. Ask Sam."
    expect(screen.getByText(words, { selector: 'p' })).toBeTruthy()
    const press = screen.getByRole('button', { name: 'Apply Template' })
    expect(press.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(press)
    expect(await screen.findByText('Nothing was applied')).toBeTruthy()
    expect(screen.getByTestId('attention-text').textContent).toBe(`${words} Nothing was changed.`)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(h.apply).not.toHaveBeenCalled()
  })

  it('with no team space and General with no admin, says to ask an organisation admin', () => {
    setup({ spaces: asMember(['fin', 'ops']).map(r => (r.id === 'gen' ? { ...r, myRole: 'MEMBER', admins: [] } : r)) })
    show()
    expect(screen.getByText(/Only General's admins create its projects. Ask an organisation admin.$/, { selector: 'p' })).toBeTruthy()
  })

  it("a space hq refuses on apply is said under the field, with no dialog and no Try again, and is not swapped for another", async () => {
    h.apply.mockRejectedValueOnce(Object.assign(new Error("Only Finance's admins create its projects. Ask Dana. Nothing was changed."), { statusCode: 403 }))
    const { rerender } = show()
    fireEvent.change(space(), { target: { value: 'fin' } })
    apply()
    expect(await screen.findByText("Only Finance's admins create its projects. Ask Dana.", { selector: 'p' })).toBeTruthy()
    expect(h.refetchSpaces).toHaveBeenCalled()
    expect(screen.queryByTestId('attention-text')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    // The spaces read again: Finance is no longer theirs, and no other space is chosen for them.
    h.reads.getSpaces = { data: asMember(['fin']), refetch: h.refetchSpaces }
    rerender(<MemoryRouter initialEntries={['/r?templateId=t1']}><Routes><Route path="/r" element={<WorkforceReviewPage />} /></Routes></MemoryRouter>)
    expect(space().value).toBe('')
    expect(space().selectedOptions[0].text).toBe('Finance')
    expect(screen.getByRole('button', { name: 'Apply Template' }).getAttribute('aria-disabled')).toBe('true')
    // The person may still choose another space themselves.
    fireEvent.change(space(), { target: { value: 'ops' } })
    apply()
    await waitFor(() => expect(h.apply).toHaveBeenLastCalledWith(expect.objectContaining({ spaceId: 'ops' })))
  })

  it('a template that makes no project asks nothing and sends no space', async () => {
    setup({ projects: [] })
    show()
    expect(screen.queryByLabelText('Space')).toBeNull()
    apply()
    await waitFor(() => expect(h.apply).toHaveBeenCalled())
    expect(h.apply.mock.calls[0][0]).not.toHaveProperty('spaceId')
  })
})

describe('who may apply, said before Apply is pressed (owner\'s walk, 4 Dec) @SC-2324', () => {
  const asRole = (role: string) => { h.reads.getUserSettings = { data: { role }, refetch: vi.fn() } }

  it('tells an organisation member, with Apply disabled and no Space field', () => {
    asRole('MEMBER')
    show()
    expect(screen.getByText(/^Only organisation admins apply workforce templates, as they add agents for the whole organisation\. Ask an organisation admin\.$/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Apply Template' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByLabelText('Space')).toBeNull()
    expect(screen.getByText('Finance crew')).toBeTruthy()
  })

  it('says the same for an agent\'s proposal, on Confirm & Apply', () => {
    asRole('MEMBER')
    h.reads = { ...h.reads, getWorkforceReviewTask: { data: { applicationData: { templateId: 't1' } }, refetch: vi.fn() } }
    show('/r?templateId=t1&taskId=task1')
    expect((screen.getByRole('button', { name: 'Confirm & Apply' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/^Only organisation admins apply/)).toBeTruthy()
  })

  it('shows an organisation admin the page as it was', async () => {
    asRole('ADMIN')
    show()
    expect(screen.queryByText(/^Only organisation admins apply/)).toBeNull()
    expect(space().value).toBe('gen')
    apply()
    await waitFor(() => expect(h.apply).toHaveBeenCalled())
  })
})
