import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ProjectOverviewView } from '../ProjectOverviewView'
import type { ProjectPreviewData } from '../types'

const person = (id: string, name: string) => ({ userId: id, name, handle: id, avatarUrl: null, state: 'active' as const })
const agent = (id: string, name: string, role: string | null) => ({ id, name, handle: id, role, avatarUrl: null })

function preview(patch: Partial<ProjectPreviewData> = {}, project: Partial<ProjectPreviewData['project']> = {}): ProjectPreviewData {
  return {
    project: {
      id: 'p1', key: 'AB', name: 'Alpha', description: 'The alpha site', accessLevel: 'OPEN', startedAt: '2030-01-01T00:00:00.000Z',
      product: null, site: { id: 's1', label: 'main-site' }, lead: person('u1', 'Priya Nair'), defaultAgentId: 'a1', ...project,
    },
    isMember: false, canJoin: true,
    people: [person('u1', 'Priya Nair'), person('u2', 'Sam Okafor')],
    agents: [agent('a1', 'Writer', 'drafts copy'), agent('a2', 'Reviewer', null)],
    taskCount: 16, openTaskCount: 3, runningCount: 1, doneCount: 12, boardCount: 2, lastRunAt: null,
    ...patch,
  }
}

function view(p: ProjectPreviewData, extra: Partial<Parameters<typeof ProjectOverviewView>[0]> = {}) {
  return render(
    <ProjectOverviewView
      preview={p} now={new Date()} renderPersonAvatar={() => null} renderAgentAvatar={() => null}
      joining={false} onJoin={() => {}} {...extra}
    />,
  )
}

describe('a project you are in', () => {
  it('shows the work on the left and the lead, people and agents on the right', () => {
    view(preview({ isMember: true, canJoin: false }), { work: <div>the member's lists</div> })
    expect(screen.getByText("the member's lists")).toBeTruthy()
    expect(screen.queryByText('Join project')).toBeNull()
    expect(screen.getByRole('region', { name: 'Lead' }).textContent).toContain('Priya Nair')
    expect(screen.getByRole('region', { name: 'People' }).textContent).toContain('Priya Nair and Sam Okafor')
    const agents = screen.getByRole('region', { name: 'Agents' })
    expect(agents.textContent).toContain('Default agent · drafts copy')
    expect(agents.textContent).toContain('Reviewer')
    expect(screen.getByText(/Open project · made .* · on main-site/)).toBeTruthy()
  })
})

describe('its access level', () => {
  it('names each of the three levels', () => {
    for (const [level, words] of [['OPEN', 'Open project'], ['SPACE', 'Open to its space'], ['PRIVATE', 'Private project']] as const) {
      const { unmount } = view(preview({}, { accessLevel: level }))
      expect(screen.getByText(new RegExp(`^${words} · made`))).toBeTruthy()
      unmount()
    }
  })
})

describe('a project you are not in', () => {
  it('shows counts and a faded shape, Join project, and no work', () => {
    const onJoin = vi.fn()
    view(preview(), { onJoin, work: <div>SECRET TASK TITLE</div> })
    expect(screen.queryByText('SECRET TASK TITLE')).toBeNull()
    expect(screen.getByTestId('work-counts').textContent).toContain('12done')
    expect(screen.getByText('Join to see its tasks and boards')).toBeTruthy()
    fireEvent.click(screen.getByText('Join project'))
    expect(onJoin).toHaveBeenCalled()
  })

  it('tells a person a closed project is closed rather than whom to ask @SC-2316', () => {
    view(preview({ canJoin: false }, { closedAt: '2026-12-01T10:00:00.000Z' }))
    const join = screen.getByRole('button', { name: 'Join project' })
    expect(join.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(join)
    expect(screen.getByRole('alert').textContent).toMatch(/It is closed: no one joins it until one of its admins reopens it/)
  })

  it('tells a person who cannot join what to do instead', () => {
    view(preview({ canJoin: false }))
    const join = screen.getByRole('button', { name: 'Join project' })
    expect(join.getAttribute('aria-disabled')).toBe('true')
    fireEvent.mouseEnter(join)
    expect(screen.getByTestId('tooltip').textContent).toMatch(/Ask someone in it, or an admin, to add you/)
    fireEvent.click(join)
    expect(screen.getByRole('alert').textContent).toMatch(/Ask someone in it, or an admin, to add you/)
  })
})

describe('an empty project', () => {
  it('says what is missing in each card with one link to add it', () => {
    const calls: string[] = []
    view(
      preview({ isMember: true, canJoin: false, taskCount: 0, people: [], agents: [] }, { lead: null, description: null }),
      {
        actions: {
          newTask: () => calls.push('task'), chooseLead: () => calls.push('lead'), addPeople: () => calls.push('people'),
          assignAgent: () => calls.push('agent'), addDescription: () => calls.push('description'),
        },
      },
    )
    expect(screen.getByText('No tasks yet')).toBeTruthy()
    for (const name of ['New task', 'Choose one', 'Add people', 'Assign an agent', '＋ Add a description']) fireEvent.click(screen.getByText(name))
    expect(calls).toEqual(['task', 'lead', 'people', 'agent', 'description'])
    expect(screen.queryByText(/Get started/)).toBeNull()
  })
})

describe('a place only its person is in: Your space or a personal project @SC-2116', () => {
  const mine = () => preview({ isMember: true, canJoin: false, people: [person('u1', 'Priya Nair')] }, { accessLevel: 'PRIVATE', lead: null })

  it('shows the work and the agents, and no lead and no people', () => {
    view(mine(), { personal: true, work: <div>my lists</div> })
    expect(screen.getByText('my lists')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Lead' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Agents' }).textContent).toContain('Writer')
    expect(screen.getByText('Only you · on main-site')).toBeTruthy()
    expect(screen.queryByText('Join project')).toBeNull()
  })

  it('opens the roster from the Agents card', () => {
    const openAgents = vi.fn()
    view(mine(), { personal: true, actions: { openAgents } })
    fireEvent.click(screen.getByRole('button', { name: 'Open the roster' }))
    expect(openAgents).toHaveBeenCalled()
  })

  it('adds a Personal projects card only when one is given (Your space)', () => {
    view(mine(), { personal: true, personalProjects: <a href="/projects/MP">My Project</a> })
    expect(screen.getByRole('region', { name: 'Personal projects' }).textContent).toContain('My Project')
  })

  it('has no Personal projects card on a personal project', () => {
    view(mine(), { personal: true })
    expect(screen.queryByRole('region', { name: 'Personal projects' })).toBeNull()
  })
})

describe('the pin right of the title (owner’s decision, 5 Dec)', () => {
  it('sits in the title’s row, just after the name', () => {
    view(preview({ isMember: true, canJoin: false }), { titlePin: <button type="button" aria-label="Pin Alpha" /> })
    const title = screen.getByRole('heading', { level: 1, name: 'Alpha' })
    expect(title.nextElementSibling).toBe(screen.getByRole('button', { name: 'Pin Alpha' }))
  })

  it('is not there when none is given', () => {
    view(preview({ isMember: true, canJoin: false }))
    expect(screen.getByRole('heading', { level: 1, name: 'Alpha' }).nextElementSibling).toBeNull()
  })
})
