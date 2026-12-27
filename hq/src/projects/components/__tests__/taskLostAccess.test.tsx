// @vitest-environment jsdom
/** A task held because the person it is for could no longer work in the project (adr-0089): its Now and its *For* say one thing. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))

const h = vi.hoisted(() => ({ data: undefined as unknown, set: vi.fn(), refetch: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: h.data, refetch: h.refetch }), useAction: () => h.set, getTaskOnBehalfOf: 'q', setTaskOnBehalfOf: 'a',
}))
vi.mock('../../../people/PersonProfileCard', () => ({ PersonProfileTrigger: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }))

import { TaskLostAccess } from '../TaskLostAccess'
import { TaskOnBehalfOfSection } from '../TaskOnBehalfOfSection'

const GROWER = { userId: 'g', username: 'Grower' }
const LEADER = { userId: 'l', username: 'Leader' }
const held = (mayWork: boolean, canReassign = true) => ({
  onBehalfOf: { ...GROWER, hasAccess: true, mayWork }, queuedBy: null, blockedForLostAccess: true, canReassign,
  candidates: canReassign ? [...(mayWork ? [GROWER] : []), LEADER] : [],
})
const onChanged = vi.fn()
const show = () => render(<><TaskLostAccess taskId="t" onChanged={onChanged} /><TaskOnBehalfOfSection taskId="t" onChanged={onChanged} /></>)

beforeEach(() => { for (const f of [h.set, h.refetch, onChanged]) f.mockReset().mockResolvedValue(undefined) })
afterEach(cleanup)

describe('a task held because its person lost the work', () => {
  it('says they can work here again, and keeps it for them in one press', async () => {
    h.data = held(true)
    show()
    expect(screen.getByText('Waiting: Grower can work here again')).toBeTruthy()
    expect(screen.getByText(/^Grower can work here again\. It waits until you choose/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/failed/i)
    fireEvent.click(screen.getByRole('button', { name: 'Keep it for Grower' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(h.set).toHaveBeenCalledWith({ taskId: 't', userId: 'g', seen: 'g' })
  })

  it('lets For choose that same person, shown as nobody chosen until then', async () => {
    h.data = held(true)
    show()
    const choice = screen.getByRole('combobox', { name: 'Owner' }) as HTMLSelectElement
    expect(choice.value).toBe('')
    fireEvent.change(choice, { target: { value: 'g' } })
    await waitFor(() => expect(h.set).toHaveBeenCalledWith({ taskId: 't', userId: 'g', seen: 'g' }))
  })

  it('offers no Keep while they cannot work here, nor to someone who may not choose', () => {
    h.data = held(false)
    show()
    expect(screen.getByText('Waiting: Grower can no longer work in this project')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    h.data = held(true, false)
    show()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText(/Somebody who works here keeps it for them/)).toBeTruthy()
  })

  it('says a refused press, and tries it again', async () => {
    h.data = held(true)
    h.set.mockRejectedValueOnce(Object.assign(new Error('This project is closed.'), { statusCode: 409 }))
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Keep it for Grower' }))
    const dialog = await screen.findByRole('dialog', { name: /The owner was not changed/ })
    expect(dialog.textContent).toContain('This project is closed.')
    expect(onChanged).not.toHaveBeenCalled()
  })
})
