// @vitest-environment jsdom
/** A task's address with a milestone's key opens the milestone (records.md RM12); any other missing key reads as a missing task. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'

const read = vi.hoisted(() => ({ data: undefined as unknown, isLoading: false, asked: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({ getMilestoneByKey: 'getMilestoneByKey', useQuery: (_q: string, args: unknown) => { read.asked = args; return read } }))

import { MilestoneOrGone } from '../MilestoneOrGone'

const show = () => render(
  <MemoryRouter initialEntries={['/tasks/BAKE-101']}>
    <Routes><Route path="/tasks/:key" element={<MilestoneOrGone taskKey="BAKE-101" onBack={() => {}} />} /><Route path="/milestones/BAKE-101" element={<p>The milestone</p>} /></Routes>
  </MemoryRouter>,
)
afterEach(() => { cleanup(); read.data = undefined; read.isLoading = false })

describe('a key no task has @SC-2438', () => {
  it('opens the milestone that has it', () => {
    read.data = { key: 'BAKE-101' }
    show()
    expect(read.asked).toEqual({ milestoneKey: 'BAKE-101' })
    expect(screen.getByText('The milestone')).toBeTruthy()
  })
  it('says nothing is missing until it has been asked, then that the task is', () => {
    read.isLoading = true
    show()
    expect(screen.queryByText(/doesn’t exist any more/)).toBeNull()
    cleanup()
    read.isLoading = false
    show()
    expect(screen.getByText('This task doesn’t exist any more')).toBeTruthy()
  })
})
