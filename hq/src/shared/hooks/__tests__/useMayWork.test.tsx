// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const mockUseQuery = vi.hoisted(() => vi.fn())
vi.mock('wasp/client/operations', () => ({
  useQuery: mockUseQuery,
  getProjects: 'getProjects',
}))

import { CLOSED_CANNOT_WORK, VIEWER_CANNOT_WORK, useMayWork, useMayWorkWhere, useWhyNotWork } from '../useMayWork'

const projects = [
  { id: 'viewer', key: 'VIEW', isMember: true, myRole: 'VIEWER' },
  { id: 'planner', key: 'PLAN', isMember: true, myRole: 'PLANNER' },
  { id: 'member', key: 'MEMB', isMember: true, myRole: 'MEMBER' },
  { id: 'admin', key: 'ADMN', isMember: true, myRole: 'ADMIN' },
  { id: 'mine', key: 'MINE', isMember: true, myRole: null },
  { id: 'open-not-joined', key: 'OPEN', isMember: false, myRole: null },
  { id: 'closed', key: 'SHUT', isMember: true, myRole: 'ADMIN', closedAt: '2026-11-30T10:00:00.000Z' },
]

describe('useMayWork: whether the signed-in person works in a project (adr-0102) @SC-627', () => {
  it.each([
    ['viewer', false],
    ['planner', false],
    ['member', true],
    ['admin', true],
    ['mine', true],
    ['open-not-joined', false],
    ['closed', false],
  ])('%s -> %s', (projectId, expected) => {
    mockUseQuery.mockReturnValue({ data: projects })
    expect(renderHook(() => useMayWork(projectId)).result.current).toBe(expected)
  })

  it('leaves the controls enabled until the projects have loaded, or when no project is known yet', () => {
    mockUseQuery.mockReturnValue({ data: undefined })
    expect(renderHook(() => useMayWork('viewer')).result.current).toBe(true)
    mockUseQuery.mockReturnValue({ data: projects })
    expect(renderHook(() => useMayWork(undefined)).result.current).toBe(true)
  })

  it('answers for each project in a list', () => {
    mockUseQuery.mockReturnValue({ data: projects })
    const mayWork = renderHook(() => useMayWorkWhere()).result.current
    expect(['viewer', 'member', 'mine'].map(mayWork)).toEqual([false, true, true])
    const byKey = renderHook(() => useMayWorkWhere('key')).result.current
    expect(['VIEW', 'MEMB', null].map(byKey)).toEqual([false, true, true])
  })
})

describe('a closed project is read-only for everyone, its admins included (spaces spec S18)', () => {
  it('says why a control is refused: closed before Viewer, nothing when the person may work', () => {
    mockUseQuery.mockReturnValue({ data: projects })
    expect(renderHook(() => useWhyNotWork('closed')).result.current).toBe(CLOSED_CANNOT_WORK)
    expect(renderHook(() => useWhyNotWork('viewer')).result.current).toBe(VIEWER_CANNOT_WORK)
    expect(renderHook(() => useWhyNotWork('admin')).result.current).toBeUndefined()
    mockUseQuery.mockReturnValue({ data: undefined })
    expect(renderHook(() => useWhyNotWork('closed')).result.current).toBeUndefined()
  })
})
