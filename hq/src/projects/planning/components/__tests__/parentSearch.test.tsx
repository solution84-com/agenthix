// @vitest-environment jsdom
/** The Parent filter's search and *Set parent…* for ticked tasks (tasks.md T4, T22; access.md A14, A17). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { TaskListRowData } from '@agenthix/ui/tasks'

vi.mock('../../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ found: undefined as unknown, error: null as unknown, asked: [] as [unknown, { enabled?: boolean } | undefined][] }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (_: string, args: unknown, o?: { enabled?: boolean }) => { h.asked.push([args, o]); return { data: o?.enabled === false ? undefined : h.found, error: h.error, dataUpdatedAt: 0, refetch: vi.fn() } },
  findTasks: 'findTasks',
}))

import { ParentSearch } from '../pickers/ParentSearch'
import { SetParentDialog, outOfReachWords } from '../../../pages/SetParentDialog'

const near = [{ id: 'a', key: 'WEB-3', title: 'Pricing page' }, { id: 'b', key: 'WEB-9', title: 'Launch' }]
const far = { id: 'f', key: 'OPS-12', title: 'Pay in three', type: { id: 'x', name: 'Initiative', icon: 'task', kind: 'INITIATIVE' }, state: 'TODO', project: { id: 'p2', key: 'OPS', name: 'Operations' }, parent: null }
const options = () => screen.getAllByRole('option').map(o => o.textContent)

beforeEach(() => { h.found = [far]; h.error = null; h.asked = [] })
afterEach(cleanup)

describe('the Parent filter @SC-2459', () => {
  it('has the list’s own parents first, asking HQ for nothing, then any task the person sees by what is typed', async () => {
    const onPick = vi.fn(), onClose = vi.fn()
    render(<ParentSearch near={near} onPick={onPick} onClose={onClose} />)
    expect(options()).toEqual(['Pricing pageWEB-3', 'LaunchWEB-9'])
    expect(h.asked.every(([, o]) => o?.enabled === false)).toBe(true)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'pay' } })
    await waitFor(() => expect(options()).toEqual(['Pay in threeInitiativeOPS-12· Operations']))
    expect(h.asked.at(-1)![0]).toEqual({ as: 'parent', text: 'pay' })
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith({ id: 'f', key: 'OPS-12', name: 'Pay in three' })
    expect(onClose).toHaveBeenCalled()
  })

  it('says when the search can’t be read, and when nothing matches', async () => {
    h.found = undefined; h.error = Object.assign(new Error('down'), { statusCode: 500 })
    const { unmount } = render(<ParentSearch near={[]} onPick={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy()
    unmount()
    h.found = []; h.error = null
    render(<ParentSearch near={[]} onPick={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('No task matches.')).toBeTruthy()
  })
})

describe('Set parent… on ticked tasks @SC-2459', () => {
  const ticked = (id: string, parent: TaskListRowData['parent'] = null, project = { id: 'p1', key: 'WEB', name: 'Website' }) => ({ id, parent, project }) as TaskListRowData
  const draw = (tasks: TaskListRowData[]) => {
    const onPick = vi.fn()
    render(<SetParentDialog tasks={tasks} near={near} onPick={onPick} onClose={vi.fn()} />)
    return onPick
  }

  it('offers no ticked task as its own parent, and sets the one chosen', () => {
    const onPick = draw([ticked('a'), ticked('t')])
    expect(screen.getAllByRole('radio').length).toBe(2)
    const set = screen.getByRole('button', { name: 'Set parent' }) as HTMLButtonElement
    expect(set.disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Launch/ }))
    expect(screen.queryByText(/will see its name/)).toBeNull()
    fireEvent.click(set)
    expect(onPick).toHaveBeenCalledWith('b')
  })

  it('finds one in another project, and says what that tells this one’s people', async () => {
    const onPick = draw([ticked('t')])
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pay' } })
    fireEvent.click(await screen.findByRole('radio', { name: /Pay in three/ }))
    expect(h.asked.at(-1)![0]).toMatchObject({ taskId: 't' })
    expect(screen.getByText('People in Website will see its name and date.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set parent' }))
    expect(onPick).toHaveBeenCalledWith('f')
  })

  it('of several projects, says whose people will see it, and finds only what is as private, or as shared, as they are @SC-2488', async () => {
    draw([ticked('t'), ticked('u', null, { id: 'p3', key: 'ADS', name: 'Adverts' }), ticked('v', null, { id: 'p2', key: 'OPS', name: 'Operations' })])
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pay' } })
    fireEvent.click(await screen.findByRole('radio', { name: /Pay in three/ }))
    expect(h.asked.at(-1)![0]).toEqual({ as: 'parent', projectId: 'p1', text: 'pay' })
    expect(screen.getByText('People in Website and Adverts will see its name and date.')).toBeTruthy()
  })

  it('takes them off, saying first which couldn’t be put back', () => {
    const onPick = draw([ticked('t', { name: 'A quiet plan' }), ticked('u', { id: 'a', key: 'WEB-3', name: 'Pricing page' })])
    fireEvent.click(screen.getByRole('radio', { name: 'No parent' }))
    expect(screen.getByText('1 of them has a parent in projects you can’t see: you couldn’t put it back.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set parent' }))
    expect(onPick).toHaveBeenCalledWith(null)
    expect(outOfReachWords([ticked('u', { id: 'a', name: 'x' })])).toBeNull()
  })
})
