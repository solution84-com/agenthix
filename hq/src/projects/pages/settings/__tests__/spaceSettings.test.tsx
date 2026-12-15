// @vitest-environment jsdom
/** A project's space, dates and who can see its tasks, in its Settings (spaces screens N20; spec S14, S17, S20). */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const ops = vi.hoisted(() => ({ updateProject: vi.fn(), setProjectAccessLevel: vi.fn(), counts: { data: { gain: 20, lose: 0, tasks: 13 } } as Record<string, unknown> }))
vi.mock('wasp/client/operations', () => ({
  useAction: (a: unknown) => a,
  useQuery: (op: string) => ({ data: undefined, refetch: vi.fn(), dataUpdatedAt: 0, ...(op === 'getProjectAccessPreview' ? ops.counts : {}) }),
  getProjectAccessPreview: 'getProjectAccessPreview',
  updateProject: ops.updateProject, setProjectAccessLevel: ops.setProjectAccessLevel,
  getSpaces: 'getSpaces', getProjectMovePreview: 'getProjectMovePreview', moveProject: 'moveProject',
}))

import { AccessSection } from '../AccessSection'
import { accessChangeWords, type AccessLevel } from '../../../screen/accessWords'
import { DatesSection } from '../DatesSection'
import { SpaceSection } from '../SpaceSection'
import type { SettingsProject } from '../types'

afterEach(() => { cleanup(); vi.clearAllMocks() })

const project = (over: Partial<SettingsProject> = {}): SettingsProject => ({
  id: 'p1', name: 'Launch costing', key: 'LC', description: null, productId: null, programId: null, accessLevel: 'PRIVATE',
  personalOwnerId: null, defaultAgentId: null, lead: null, executionSite: null, product: null, program: null, agents: [], tasks: [], ...over,
})
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)
const FINANCE = { id: 'fin', key: 'finance', name: 'Finance', kind: 'TEAM' as const }

describe('who can see its tasks: three choices (adr-0232) @SC-2311', () => {
  it('offers its admins only its people, its space by name, and the organisation, and asks before it sends SPACE', async () => {
    ops.setProjectAccessLevel.mockResolvedValue({})
    wrap(<AccessSection project={project()} canEdit spaceName="Finance" />)
    // The cards New project offers, each with its name first and what it means after.
    const choices = screen.getAllByRole('radio').map(r => r.closest('label')!.querySelector('span > span')!.textContent)
    expect(choices).toEqual(['Only its people', 'Everyone in Finance', 'Everyone in the organisation'])
    // "Who can see its tasks" is said once, by the part's label; the cards' own legend is read out only.
    expect(screen.getAllByText('Who can see its tasks').filter(el => !el.className.includes('sr-only'))).toHaveLength(1)
    fireEvent.click(screen.getByRole('radio', { name: /^Everyone in Finance/ }))
    expect(ops.setProjectAccessLevel).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Show its tasks to everyone in Finance?' })
    expect(dialog.textContent).toContain('20 more people will see its 13 tasks, their comments and its milestones, and can comment.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show its tasks' }))
    await waitFor(() => expect(ops.setProjectAccessLevel).toHaveBeenCalledWith({ projectId: 'p1', accessLevel: 'SPACE' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('leaves the choice as it was on Cancel', () => {
    wrap(<AccessSection project={project({ accessLevel: 'OPEN' })} canEdit spaceName="Finance" />)
    fireEvent.click(screen.getByRole('radio', { name: /^Only its people/ }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Keep its tasks to its people?' })).getByRole('button', { name: 'Cancel' }))
    expect(ops.setProjectAccessLevel).not.toHaveBeenCalled()
    expect((screen.getByRole('radio', { name: /^Everyone in the organisation/ }) as HTMLInputElement).checked).toBe(true)
  })

  it('waits until who it changes is counted, and says when it could not be', () => {
    ops.counts = { data: undefined }
    wrap(<AccessSection project={project()} canEdit spaceName="Finance" />)
    fireEvent.click(screen.getByRole('radio', { name: /^Everyone in Finance/ }))
    expect(screen.getByText('Counting who this changes…')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show its tasks' })).toHaveProperty('disabled', true)
    cleanup()
    ops.counts = { data: undefined, error: new Error('network') }
    wrap(<AccessSection project={project()} canEdit spaceName="Finance" />)
    fireEvent.click(screen.getByRole('radio', { name: /^Everyone in Finance/ }))
    expect(screen.getByText(/How many people this changes could not be read/)).toBeTruthy()
    ops.counts = { data: { gain: 20, lose: 0, tasks: 13 } }
  })

  it('says what a wider and a narrower choice does, and when it changes nobody today', () => {
    const says = (from: AccessLevel, to: AccessLevel, gain: number, lose: number) => accessChangeWords(from, to, 'Finance', { gain, lose, tasks: 1 }).says.join(' ')
    expect(says('SPACE', 'OPEN', 1, 0)).toContain('1 more person will see its one task')
    expect(says('PRIVATE', 'SPACE', 0, 0)).toContain('Nobody new sees them today. Whoever comes to Finance will.')
    expect(says('OPEN', 'SPACE', 0, 20)).toBe('20 people will stop seeing it. Their comments stay. To keep someone, add them in Members first.')
    expect(accessChangeWords('OPEN', 'SPACE', 'Finance', undefined)).toEqual({ title: 'Keep its tasks to Finance?', confirm: 'Only Finance', says: [] })
  })

  it('says it as text to everyone else', () => {
    wrap(<AccessSection project={project({ accessLevel: 'SPACE' })} canEdit={false} spaceName="Finance" />)
    expect(screen.getByText('Everyone in Finance')).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
  })
})

describe('its dates (S17) @SC-2308', () => {
  it('reads as one phrase, or Ongoing, to anyone who may not change them', () => {
    wrap(<DatesSection project={project({ startsOn: '2027-02-01T00:00:00.000Z', finishesOn: '2027-05-31T00:00:00.000Z' })} canEdit={false} />)
    expect(screen.getByText('1 Feb 2027 – 31 May 2027')).toBeTruthy()
    cleanup()
    wrap(<DatesSection project={project()} canEdit={false} />)
    expect(screen.getByText('Ongoing')).toBeTruthy()
  })

  it('saves a changed day as YYYY-MM-DD, clears one as null, and refuses a finish before the start without sending', async () => {
    ops.updateProject.mockResolvedValue({})
    wrap(<DatesSection project={project({ startsOn: '2027-02-01T00:00:00.000Z' })} canEdit />)
    fireEvent.change(screen.getByLabelText('Finishes'), { target: { value: '2027-05-31' } })
    await waitFor(() => expect(ops.updateProject).toHaveBeenCalledWith({ projectId: 'p1', finishesOn: '2027-05-31' }))
    fireEvent.change(screen.getByLabelText('Finishes'), { target: { value: '2027-01-15' } })
    expect(screen.getByText(/The finish is before the start/)).toBeTruthy()
    expect(ops.updateProject).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByLabelText('Finishes'), { target: { value: '' } })
    await waitFor(() => expect(ops.updateProject).toHaveBeenLastCalledWith({ projectId: 'p1', finishesOn: null }))
  })
})

describe('a finish before the start (S17; handling-errors handler 12) @SC-2308', () => {
  const reason = 'The finish is before the start: a project finishes on or after 1 Feb 2027.'

  it('is said under the Finishes field, as New project says it, and not beside the part; the field keeps the day until it is fixed', () => {
    wrap(<DatesSection project={project({ startsOn: '2027-02-01T00:00:00.000Z' })} canEdit />)
    const finishes = screen.getByLabelText('Finishes') as HTMLInputElement
    fireEvent.change(finishes, { target: { value: '2027-01-15' } })
    const said = screen.getByText(reason)
    // Under its field: inside the Finishes field's own box, after the field.
    const field = screen.getByText('Finishes', { selector: 'label' }).parentElement!
    expect(field.contains(finishes)).toBe(true)
    expect(field.contains(said)).toBe(true)
    expect(finishes.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    expect(finishes.value).toBe('2027-01-15')
    expect(ops.updateProject).not.toHaveBeenCalled()
  })

  it('once the start is moved back, saves both days, so the finish that was refused is not left unsaved', async () => {
    ops.updateProject.mockResolvedValue({})
    wrap(<DatesSection project={project({ startsOn: '2027-02-01T00:00:00.000Z' })} canEdit />)
    fireEvent.change(screen.getByLabelText('Finishes'), { target: { value: '2027-01-15' } })
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2027-01-01' } })
    await waitFor(() => expect(ops.updateProject).toHaveBeenCalledWith({ projectId: 'p1', startsOn: '2027-01-01', finishesOn: '2027-01-15' }))
    expect(screen.queryByText(/The finish is before the start/)).toBeNull()
  })
})

describe('a save that fails, under StrictMode as the development server and end-to-end runs draw it (usability round 1) @SC-2321', () => {
  it('opens the dialog for a failed access save, and the part is not left busy', async () => {
    ops.setProjectAccessLevel.mockRejectedValue(new Error('network'))
    render(<React.StrictMode><MemoryRouter><AccessSection project={project()} canEdit spaceName="Finance" /></MemoryRouter></React.StrictMode>)
    fireEvent.click(screen.getByRole('radio', { name: /^Everyone in Finance/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Show its tasks' }))
    expect(await screen.findByText("Who can see its tasks wasn't changed")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    // The cards are disabled as one, by their fieldset, while a save is under way.
    await waitFor(() => expect(screen.getByRole('radio', { name: /^Only its people/ }).closest('fieldset')!.disabled).toBe(false))
  })

  it('puts the date back as stored after a failed save', async () => {
    ops.updateProject.mockRejectedValue(new Error('network'))
    render(<React.StrictMode><MemoryRouter><DatesSection project={project()} canEdit /></MemoryRouter></React.StrictMode>)
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2027-01-05' } })
    expect(await screen.findByText("Dates wasn't changed")).toBeTruthy()
    await waitFor(() => expect((screen.getByLabelText('Starts') as HTMLInputElement).value).toBe(''))
  })
})

describe('the days a failed save puts back @SC-2308', () => {
  it('puts both days back as stored when the save that carried a refused finish fails', async () => {
    ops.updateProject.mockRejectedValue(new Error('network'))
    wrap(<DatesSection project={project({ startsOn: '2027-02-01T00:00:00.000Z' })} canEdit />)
    fireEvent.change(screen.getByLabelText('Finishes'), { target: { value: '2027-01-15' } })
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2027-01-01' } })
    expect(await screen.findByText("Dates wasn't changed")).toBeTruthy()
    expect(ops.updateProject).toHaveBeenCalledWith({ projectId: 'p1', startsOn: '2027-01-01', finishesOn: '2027-01-15' })
    await waitFor(() => expect((screen.getByLabelText('Starts') as HTMLInputElement).value).toBe('2027-02-01'))
    expect((screen.getByLabelText('Finishes') as HTMLInputElement).value).toBe('')
  })

  it('names each day by its own label alone, not with the part\'s "Dates", which labels the first field too', () => {
    wrap(<DatesSection project={project()} canEdit />)
    for (const day of ['Starts', 'Finishes']) expect(screen.getByLabelText(day).getAttribute('aria-label')).toBe(day)
  })
})

describe('its space, and moving it (N20, S20, S24) @SC-2317', () => {
  it('names its space, opening it; an org admin sees Move to another space…', () => {
    wrap(<SpaceSection project={project()} space={FINANCE} failed={false} onRetry={vi.fn()} mayMove />)
    expect(screen.getByRole('link', { name: 'Finance' }).getAttribute('href')).toBe('/spaces/finance')
    // The section's heading already says Space: its part's label is read out only.
    expect(screen.getByText('Space', { selector: 'label' }).className).toMatch(/\bsr-only\b/)
    fireEvent.click(screen.getByRole('button', { name: 'Move to another space…' }))
    expect(screen.getByRole('dialog', { name: 'Move Launch costing to another space' })).toBeTruthy()
  })

  it('offers no move to anyone else, nor for a personal project', () => {
    wrap(<SpaceSection project={project()} space={FINANCE} failed={false} onRetry={vi.fn()} mayMove={false} />)
    expect(screen.queryByRole('button', { name: 'Move to another space…' })).toBeNull()
    cleanup()
    wrap(<SpaceSection project={project({ personalOwnerId: 'u1' })} space={{ id: 'me', key: 'person-u1', name: 'Dana', kind: 'PERSON' }} failed={false} onRetry={vi.fn()} mayMove />)
    expect(screen.getByRole('link', { name: 'Your space' }).getAttribute('href')).toBe('/space')
    expect(screen.queryByRole('button', { name: 'Move to another space…' })).toBeNull()
  })

  it('says when its space could not be read, with Try again', () => {
    const retry = vi.fn()
    wrap(<SpaceSection project={project()} space={undefined} failed onRetry={retry} mayMove />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Move to another space…' })).toBeNull()
  })
})
