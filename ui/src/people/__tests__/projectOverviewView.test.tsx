import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ProjectOverviewView } from '../ProjectOverviewView'
import type { ProjectPreviewData } from '../types'

const person = (id: string, name: string) => ({ userId: id, name, handle: id, avatarUrl: null, state: 'active' as const })
const agent = (id: string, name: string, role: string | null) => ({ id, name, handle: id, role, avatarUrl: null })

function preview(patch: Partial<ProjectPreviewData> = {}, project: Partial<ProjectPreviewData['project']> = {}): ProjectPreviewData {
  return {
    project: {
      id: 'p1', key: 'AB', name: 'Alpha', description: 'The alpha site',
      lead: person('u1', 'Priya Nair'), defaultAgentId: 'a1', ...project,
    },
    people: [person('u1', 'Priya Nair'), person('u2', 'Sam Okafor')],
    agents: [agent('a1', 'Writer', 'drafts copy'), agent('a2', 'Reviewer', null)],
    ...patch,
  }
}

function view(p: ProjectPreviewData, extra: Partial<Parameters<typeof ProjectOverviewView>[0]> = {}) {
  return render(
    <ProjectOverviewView
      preview={p} renderPersonAvatar={() => null} renderAgentAvatar={() => null} body={<div>how it is going</div>} {...extra}
    />,
  )
}

describe('a project', () => {
  it('shows how it is going on the left and the lead, people and agents on the right', () => {
    view(preview())
    expect(screen.getByText('how it is going')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Lead' }).textContent).toContain('Priya Nair')
    expect(screen.getByRole('region', { name: 'People' }).textContent).toContain('Priya Nair and Sam Okafor')
    const agents = screen.getByRole('region', { name: 'Agents' })
    expect(agents.textContent).toContain('Default agent · drafts copy')
    expect(agents.textContent).toContain('Reviewer')
  })

  it('says its space and dates in one line', () => {
    view(preview(), { facts: ['Commerce', '1 Nov – 3 Mar'] })
    expect(screen.getByText('Commerce · 1 Nov – 3 Mar')).toBeTruthy()
  })

  it('offers no Join, to anyone (adr-0232)', () => {
    view(preview())
    expect(screen.queryByText(/join/i)).toBeNull()
  })
})

describe('an empty project', () => {
  it('says what is missing in each card with one link to add it', () => {
    const calls: string[] = []
    view(
      preview({ people: [], agents: [] }, { lead: null, description: null }),
      {
        actions: {
          chooseLead: () => calls.push('lead'), addPeople: () => calls.push('people'),
          assignAgent: () => calls.push('agent'), addDescription: () => calls.push('description'),
        },
      },
    )
    for (const name of ['Choose one', 'Add people', 'Assign an agent', '＋ Add a description']) fireEvent.click(screen.getByText(name))
    expect(calls).toEqual(['lead', 'people', 'agent', 'description'])
    expect(screen.queryByText(/Get started/)).toBeNull()
  })
})

describe('a place only its person is in: Your space or a personal project @SC-2116', () => {
  const mine = () => preview({ people: [person('u1', 'Priya Nair')] }, { lead: null })

  it('shows how it is going and the agents, and no lead and no people', () => {
    view(mine(), { personal: true })
    expect(screen.getByText('how it is going')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Lead' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Agents' }).textContent).toContain('Writer')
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
    view(preview(), { titlePin: <button type="button" aria-label="Pin Alpha" /> })
    const title = screen.getByRole('heading', { level: 1, name: 'Alpha' })
    expect(title.nextElementSibling).toBe(screen.getByRole('button', { name: 'Pin Alpha' }))
  })

  it('is not there when none is given', () => {
    view(preview())
    expect(screen.getByRole('heading', { level: 1, name: 'Alpha' }).nextElementSibling).toBeNull()
  })
})
