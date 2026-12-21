// @vitest-environment jsdom
/** The preview's names (every screen reviewed, People walkthrough). */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'

const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/people')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), Search: icon, ChevronDown: icon, Loader2: icon, Plus: icon, Check: icon }
})
import {
  ProjectOverviewView, type PersonData, type ProjectPreviewData,
} from '@agenthix/ui/people'

afterEach(cleanup)

const avatar = (p: { name: string }) => <span>{p.name.slice(0, 2)}</span>
const person = (id: string, name: string, handle: string | null = id): PersonData => ({ userId: id, name, handle, avatarUrl: null, state: 'active' })

describe('the preview\'s names', () => {
  const many = Array.from({ length: 14 }, (_, i) => person(`u${i}`, `Person Number${i}`))
  const preview = (over: Partial<ProjectPreviewData> = {}): ProjectPreviewData => ({
    project: {
      id: 'p1', key: 'WEB', name: 'Website', description: null,
      lead: null, defaultAgentId: null,
    },
    people: many, agents: [], ...over,
  })
  const view = (p: ProjectPreviewData) => render(
    <ProjectOverviewView preview={p} renderPersonAvatar={avatar} renderAgentAvatar={avatar} body={null} />,
  )

  it('shows each picture with its own name, and counts the rest of a long list', () => {
    view(preview())
    expect(screen.getByText('Person Number0, Person Number1, Person Number2 and 11 more')).toBeTruthy()
    expect(screen.queryByText('Person Number8')).toBeNull()
  })

  it('still shows names when a person has a blank one, and says when there is no agent', () => {
    view(preview({ people: [person('u1', 'Dana'), person('u2', '  ', 'blank')] }))
    expect(screen.getByText(/Dana/)).toBeTruthy()
    expect(screen.getByText('No agent here yet')).toBeTruthy()
  })
})
