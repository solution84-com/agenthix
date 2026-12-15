import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/client/operations', () => ({ useQuery: vi.fn(), getProjects: 'getProjects', getDemoInfo: 'getDemoInfo' }))

import { CANNOT_CHANGE_WORK, CANNOT_CHOOSE_AGENT, CANNOT_CHOOSE_PERSON, CANNOT_PLAN, taskRights } from '../useTaskRights'
import { CLOSED_CANNOT_WORK } from '../useMayWork'

describe('what each role may do to a task (tasks.md T3) @SC-2445', () => {
  it.each([
    ['VIEWER', { whyNotPlan: CANNOT_PLAN, whyNotAgent: CANNOT_PLAN, whyNotWork: CANNOT_CHANGE_WORK, whyNotPerson: CANNOT_CHOOSE_PERSON, admin: false }],
    ['PLANNER', { whyNotPlan: undefined, whyNotAgent: CANNOT_CHOOSE_AGENT, whyNotWork: CANNOT_CHANGE_WORK, whyNotPerson: CANNOT_CHOOSE_PERSON, admin: false }],
    ['MEMBER', { whyNotPlan: undefined, whyNotAgent: undefined, whyNotWork: undefined, whyNotPerson: CANNOT_CHOOSE_PERSON, admin: false }],
    ['ADMIN', { whyNotPlan: undefined, whyNotAgent: undefined, whyNotWork: undefined, whyNotPerson: undefined, admin: true }],
  ] as const)('%s', (myRole, expected) => {
    const rights = taskRights({ isMember: true, myRole })
    expect(rights).toMatchObject(expected)
    expect(rights.whyNotComment).toBeUndefined()
  })

  it('someone the project is only open to is as a Viewer; in their own project everything is theirs', () => {
    expect(taskRights({ isMember: false, myRole: null })).toEqual(taskRights({ isMember: true, myRole: 'VIEWER' }))
    expect(taskRights({ isMember: true, myRole: null })).toEqual(taskRights({ isMember: true, myRole: 'ADMIN' }))
  })

  it('nobody changes or comments in a closed project', () => {
    const { known, admin, ...why } = taskRights({ isMember: true, myRole: 'ADMIN', closedAt: '2026-11-30T10:00:00.000Z' })
    expect([known, admin, ...new Set(Object.values(why))]).toEqual([true, false, CLOSED_CANNOT_WORK])
  })

  it("a demo's visitor doesn't comment; someone who plans there does", () => {
    expect(taskRights({ isMember: true, myRole: 'VIEWER' }, true).whyNotComment).toBeTruthy()
    expect(taskRights({ isMember: true, myRole: 'PLANNER' }, true).whyNotComment).toBeUndefined()
  })

  it('refuses nothing while the projects are read', () => {
    expect(taskRights(undefined)).toEqual({ known: false, admin: false })
  })
})
