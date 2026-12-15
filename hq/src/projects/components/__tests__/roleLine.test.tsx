// @vitest-environment jsdom
/** The line at the top of a task's details: their role, what it lets them do, and whom to ask for more (tasks.md T5a). */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const h = vi.hoisted(() => ({ answer: undefined as unknown, projects: [] as unknown[] }))
vi.mock('wasp/client/operations', () => ({ useQuery: (q: string) => ({ data: q === 'getProjects' ? h.projects : h.answer }), getRoleToAsk: 'getRoleToAsk', getProjects: 'getProjects' }))
vi.mock('../../../shared/hooks/useTaskRights', () => ({ useTaskRights: () => ({ known: true }) }))
vi.mock('../../../people/PersonProfileCard', () => ({ PersonProfileTrigger: ({ children }: { children: React.ReactNode }) => <span role="button">{children}</span> }))

import { PageRoleLine, RoleLine } from '../RoleLine'

const MOBILE = { id: 'p1', name: 'Fernhill Mobile' }
const AVERY = { userId: 'u1', name: 'Avery Chen' }, BLAIR = { userId: 'u2', name: 'Blair Okafor' }
const draw = (answer: unknown, comments = true) => {
  h.answer = answer
  return render(<MemoryRouter><RoleLine project={MOBILE} comments={comments} /></MemoryRouter>)
}
const said = () => screen.getByRole('note').textContent

afterEach(cleanup)

describe('what a Viewer and a Planner are told @T5a @SC-2491', () => {
  it('a Viewer, with the one admin named', () => {
    draw({ role: 'VIEWER', closed: false, from: 'project', admins: [AVERY] })
    expect(said()).toBe('You’re a Viewer in Fernhill Mobile. You can read and comment. To plan here too, ask a project admin to make you a Planner: Avery Chen.')
    expect(screen.getByRole('button', { name: 'Avery Chen' })).toBeTruthy()
  })

  it('a Planner, who is to ask to be a Member', () => {
    draw({ role: 'PLANNER', closed: false, from: 'project', admins: [AVERY] })
    expect(said()).toBe('You’re a Planner in Fernhill Mobile. You can change the plan. To choose agents and run tasks too, ask a project admin to make you a Member: Avery Chen.')
  })

  it('with several admins, "a project admin" shows them all', () => {
    draw({ role: 'VIEWER', closed: false, from: 'project', admins: [AVERY, BLAIR] })
    expect(said()).toBe('You’re a Viewer in Fernhill Mobile. You can read and comment. To plan here too, ask a project admin to make you a Planner.')
    const who = screen.getByRole('button', { name: 'project admin' })
    expect(who.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(who)
    expect(screen.getByTestId('admins-to-ask').textContent).toBe('Avery Chen, Blair Okafor')
  })

  it('with none in the project, its organisation admins are named the same way @T5b', () => {
    draw({ role: 'VIEWER', closed: false, from: 'organisation', admins: [AVERY, BLAIR] })
    expect(said()).toBe('You’re a Viewer in Fernhill Mobile. You can read and comment. To plan here too, ask an organisation admin to make you a Planner.')
    fireEvent.click(screen.getByRole('button', { name: 'organisation admin' }))
    expect(screen.getByTestId('admins-to-ask').textContent).toBe('Avery Chen, Blair Okafor')
    cleanup()
    draw({ role: 'PLANNER', closed: false, from: 'organisation', admins: [BLAIR] })
    expect(said()).toMatch(/ask an organisation admin to make you a Member: Blair Okafor\.$/)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('a demo visitor, who may not comment, is not told they may', () => {
    draw({ role: 'VIEWER', closed: false, from: 'project', admins: [AVERY] }, false)
    expect(said()).toContain('You can read it. To plan')
  })
})

describe('what anyone else is told @T5a @SC-2491', () => {
  it('a closed project says so, and names nobody', () => {
    draw({ role: null, closed: true, from: 'project', admins: [] })
    expect(said()).toBe('Fernhill Mobile is closed: nothing in it changes.')
  })

  it('who may change everything, and anyone while it is read, are told nothing', () => {
    draw({ role: null, closed: false, from: 'project', admins: [] })
    expect(screen.queryByRole('note')).toBeNull()
    cleanup()
    draw(undefined)
    expect(screen.queryByRole('note')).toBeNull()
  })
})

describe('a page that leaves something out of a closed project @T5b @SC-2492', () => {
  const closedProject = () => {
    h.answer = { role: null, closed: true, from: 'project', admins: [] }
    h.projects = [{ id: 'p1', name: 'Fernhill Mobile', myRole: 'ADMIN', closedAt: new Date() }]
  }
  it("says nothing inside the project's own frame, whose line says it is closed, with Reopen", () => {
    closedProject()
    render(<MemoryRouter><PageRoleLine projectId="p1" when /></MemoryRouter>)
    expect(screen.queryByRole('note')).toBeNull()
  })
  it('says it on a page of its own, outside the frame', () => {
    closedProject()
    render(<MemoryRouter><PageRoleLine projectId="p1" when framed={false} /></MemoryRouter>)
    expect(said()).toBe('Fernhill Mobile is closed: nothing in it changes.')
  })
})
