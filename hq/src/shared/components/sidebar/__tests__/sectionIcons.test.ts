import { describe, it, expect } from 'vitest'
import { Circle, Cpu, GitBranch, KeyRound, Sparkles, Workflow } from 'lucide-react'
import { sectionIcon } from '../sectionIcons'
import { PLACE_ICONS } from '../placeIcons'

describe('a project section’s icon in the project menu', () => {
  it.each([
    ['workflows', Workflow],
    ['skills', Sparkles],
    ['github', GitBranch],
    ['secrets', KeyRound],
    ['computers', Cpu],
  ])('draws %s with its own icon, not the fallback circle', (id, icon) => {
    expect(sectionIcon('project', id)).toBe(icon)
    expect(sectionIcon('project', id)).not.toBe(Circle)
  })
})

describe('Your space’s Projects row', () => {
  it('is the briefcase, as Projects is everywhere, not the fallback circle (design-2 M1)', () => {
    expect(sectionIcon('space', 'projects')).toBe(PLACE_ICONS.projects)
  })
})
