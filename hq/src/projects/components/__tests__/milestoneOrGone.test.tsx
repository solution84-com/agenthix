// @vitest-environment jsdom
/** A task's address with a milestone's key opens the milestone (records.md RM12); any other missing key reads as a missing task. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'

const read = vi.hoisted(() => ({ data: undefined as unknown, error: null as unknown, dataUpdatedAt: 0, refetch: vi.fn(), asked: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({ getMilestoneByKey: 'getMilestoneByKey', useQuery: (_q: string, args: unknown) => { read.asked = args; return read } }))

import { MilestoneOrGone } from '../MilestoneOrGone'

const onMissing = vi.fn()
const refused = (statusCode: number) => Object.assign(new Error('Milestone not found'), { statusCode })
const show = () => render(
  <MemoryRouter initialEntries={['/tasks/BAKE-101']}>
    <Routes><Route path="/tasks/:key" element={<MilestoneOrGone taskKey="BAKE-101" onMissing={onMissing} />} /><Route path="/milestones/BAKE-101" element={<p>The milestone</p>} /></Routes>
  </MemoryRouter>,
)
afterEach(() => { cleanup(); read.data = undefined; read.error = null; read.refetch.mockReset(); onMissing.mockReset() })

describe('a key no task has @SC-2438', () => {
  it('opens the milestone that has it', () => {
    read.data = { key: 'BAKE-101' }
    show()
    expect(read.asked).toEqual({ milestoneKey: 'BAKE-101' })
    expect(screen.getByText('The milestone')).toBeTruthy()
  })
  it('says nothing is missing until it has been asked, then that the task is, with the ways on', () => {
    show()
    expect(screen.queryByTestId('not-found')).toBeNull()
    expect(onMissing).not.toHaveBeenCalled()
    cleanup()
    read.error = refused(404)
    show()
    expect(screen.getByRole('heading', { name: 'There is no task BAKE-101 here' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to your tasks' }).getAttribute('href')).toBe('/tasks')
    expect(onMissing).toHaveBeenCalled()
  })
  it('a failed read says it failed, with Try again, and not that the task is missing @SC-1937', () => {
    read.error = refused(500)
    show()
    expect(screen.queryByTestId('not-found')).toBeNull()
    expect(screen.getByText('BAKE-101 could not be read')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(read.refetch).toHaveBeenCalled()
  })
})
