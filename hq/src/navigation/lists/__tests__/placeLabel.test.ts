import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { projectLabel } from '../placeLabel'
import { builtInItem } from '../boardSource'

describe('what a list panel calls a project', () => {
  it('Your space\'s own project is Your space, whatever its stored name', () => {
    expect(projectLabel({ name: 'Personal', personalSpace: true })).toBe('Your space')
  })

  it('any other project keeps its name', () => {
    expect(projectLabel({ name: 'Personal', personalSpace: false })).toBe('Personal')
    expect(projectLabel({ name: 'Execution', personalSpace: false })).toBe('Execution')
  })

  it('a built-in board of Your space says it lives in Your space', () => {
    const board = builtInItem({ id: 'p1', key: 'PERS', name: 'Personal', personalSpace: true }, { key: 'state', name: 'Task state' } as never)
    expect(board).toMatchObject({ projectName: 'Your space', href: expect.stringMatching(/^\/space\?/) })
  })
})
