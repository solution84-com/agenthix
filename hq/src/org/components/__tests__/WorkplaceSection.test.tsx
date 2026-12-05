// @vitest-environment jsdom
/** The workplace cards: All spaces and Library join today's, and Library's Needs you shows only to someone who can act on it (L1, L3). */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const data = vi.hoisted(() => ({ library: undefined as unknown, spaces: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({
    data: q === 'getLibraryAssets' ? data.library : q === 'getSpaces' ? data.spaces : undefined,
  }),
  getWorkplacePeople: 'getWorkplacePeople', getOrgAgents: 'getOrgAgents', getTeams: 'getTeams', getProducts: 'getProducts',
  getPrograms: 'getPrograms', listKnowledgePages: 'listKnowledgePages', getLibraryAssets: 'getLibraryAssets', getSpaces: 'getSpaces',
}))
vi.mock('../../../people/AuthedPersonAvatar', () => ({ AuthedPersonAvatar: () => null }))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { WorkplaceSection } from '../WorkplaceSection'

const row = (statuses: string[]) => ({ statuses, partners: [] })
const library = (mayMake: boolean) => ({
  rows: [row(['waiting']), row(['update']), row(['ok'])],
  isAdmin: false, mayAdd: mayMake, mayAddFromAgenthix: false, mayAddFromOutside: false, mayMake, marketplace: false,
})
const show = () => render(<MemoryRouter><WorkplaceSection isAdmin={false} /></MemoryRouter>)

beforeEach(() => { data.library = undefined; data.spaces = [{ kind: 'PERSONAL' }, { kind: 'TEAM' }, { kind: 'TEAM' }] })
afterEach(cleanup)

describe('the workplace cards beside the rail', () => {
  it('has an All spaces card opening /spaces and a Library card opening /library', () => {
    show()
    expect(screen.getByRole('link', { name: /^All spaces/ }).getAttribute('href')).toBe('/spaces')
    expect(screen.getByRole('link', { name: /^Library/ }).getAttribute('href')).toBe('/library')
    expect(screen.getByRole('link', { name: /^All spaces/ }).textContent).toContain('2')
  })

  it('shows Library\'s Needs you count to someone who can act on it', () => {
    data.library = library(true)
    show()
    expect(screen.getByRole('link', { name: /^Library/ }).textContent).toContain('2 need you')
  })

  it('shows nobody else a Needs you count', () => {
    data.library = library(false)
    show()
    expect(screen.getByRole('link', { name: /^Library/ }).textContent).not.toMatch(/need/)
  })
})
