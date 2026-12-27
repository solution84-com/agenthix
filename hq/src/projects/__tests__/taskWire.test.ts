import { describe, it, expect } from 'vitest'
import type { Board } from 'wasp/entities'
import { labelsOf, taskCommentView, taskFields, type TaskWithKind } from '../taskWire'
import { boardFields } from '../projectWire'
import type { TaskPointer } from '@agenthix/core'
import type { ShownPointers } from '../planning/shownPointers'

const at = new Date('2026-10-21T09:00:00Z')

/** Nothing to point to. */
const NONE: ShownPointers = { parents: new Map(), milestones: new Map() }
const under = (id: string, parent: TaskPointer): ShownPointers => ({ ...NONE, parents: new Map([[id, parent]]) })

function taskRow(over: Partial<TaskWithKind> = {}): TaskWithKind {
  return {
    id: 't1', title: 'Ship it', description: null, projectId: 'p1', number: 7,
    typeId: null, columnId: null, state: 'BACKLOG', rank: null, executionState: 'NOT_STARTED',
    sprintId: null, modelChoice: null, assignedAgentId: 'a1', assignedUserId: null, assignedConnectionId: null, assignedViaConnection: null,
    reportedState: null, reportedWhere: null, reportedLink: null, reportedAt: null, ownerUnread: false, priority: 'HIGH', labels: ['ops'], archived: false,
    doneAt: null, runState: 'RUN_NONE', runStateReason: null, runId: null, runCount: 0,
    applicationData: { template: 'secret' }, lastWorkedAt: null, runStartedBy: null,
    runOnBehalfOfUserId: null, queueDepth: 0, onBehalfOfUserId: 'u1', queuedByUserId: null, queuedViaConnection: null, queuedByAgentId: null,
    queuedBySessionId: null, scheduleAt: null,
    scheduleNextDueAt: null, scheduleSetByUserId: null, scheduleSetByAgentId: null, planStart: null, planFinish: null,
    type: null, parentId: null, rewordedById: null, rewordedAt: null, milestoneId: null, operationalSince: null, workspaceId: null, createdAt: at, updatedAt: at,
    ...over,
  }
}

describe('a task as the client protocol declares it @SC-1142', () => {
  it('carries the declared fields and leaves applicationData, and anything a row gains, in hq', () => {
    const row = { ...taskRow(), assignedAgent: { id: 'a1', name: 'Kernel', handle: 'kernel' }, addedLater: 1 }
    const wire = taskFields(row, true, NONE)
    expect(wire).not.toHaveProperty('applicationData')
    expect(wire).not.toHaveProperty('assignedAgent')
    expect(wire).not.toHaveProperty('addedLater')
    expect(wire).toMatchObject({ id: 't1', number: 7, labels: ['ops'], createdAt: at, result: null })
  })

  it("carries its latest run's result when the row was read with it", () => {
    expect(taskFields({ ...taskRow(), result: 'Two links fixed' }, true, NONE).result).toBe('Two links fixed')
  })

  it('reads labels stored as anything but a list of words as none, and drops what is not a word', () => {
    expect(labelsOf(['a', 2, 'b'])).toEqual(['a', 'b'])
    expect(labelsOf({ a: 1 })).toEqual([])
    expect(labelsOf(null)).toEqual([])
  })

  it('names its parent as the reader is shown it, and never by the id alone', () => {
    const [seen, unseen] = [{ name: 'Pay in three', date: null, id: 'p1', key: 'GROW-12' }, { name: 'Pay in three', date: null }]
    expect(taskFields(taskRow({ parentId: 'p1' }), true, under('p1', seen)).parent).toEqual(seen)
    const wire = taskFields(taskRow({ parentId: 'p1' }), true, under('p1', unseen))
    expect(wire.parent).toStrictEqual(unseen)
    expect(JSON.stringify(wire)).not.toMatch(/parentId|"p1","key/)
    expect(taskFields(taskRow(), true, NONE).parent).toBeNull()
  })

  it("names its milestone as the reader is shown it, and never by the row's id", () => {
    const row = taskRow({ milestoneId: 'm1' })
    const unseen = { name: 'Opening day', date: null, released: false }
    const shown = (milestoneId: string | null): ShownPointers => ({ ...NONE, milestones: new Map([['t1', { milestone: unseen, milestoneId, operational: null }]]) })
    for (const seesWork of [true, false]) {
      expect(taskFields(row, seesWork, shown(null))).toMatchObject({ milestone: unseen, milestoneId: null })
      expect(taskFields(row, seesWork, shown('m1')).milestoneId).toBe('m1')
      expect(taskFields(row, seesWork, NONE)).toMatchObject({ milestone: null, milestoneId: null })
    }
  })

  it("says nothing of its runs to someone who doesn't see the work, whatever the row has", () => {
    const ran = taskRow({ runState: 'RUN_ACTIVE', executionState: 'RUNNING', modelChoice: 'fast', runId: 'r1' })
    expect(taskFields(ran, false, NONE)).toMatchObject({ runState: null, executionState: null, modelChoice: null, runId: null })
    expect(taskFields(ran, true, NONE)).toMatchObject({ runState: 'RUN_ACTIVE', executionState: 'RUNNING' })
  })

  it('gives a comment its agent as a reference only', () => {
    const view = taskCommentView({
      id: 'c1', taskId: 't1', authorType: 'AGENT', agentId: 'a1', userId: null, viaConnection: null, runId: 'r1',
      content: 'done', parentId: 'c0', savedFromConversation: false, open: false, editedAt: null, resolvedAt: null, resolvedById: null, createdAt: at, agent: { id: 'a1', name: 'Kernel', handle: 'kernel', avatarUrl: 'x' } as never,
    }, true)
    expect(view.agent).toEqual({ id: 'a1', name: 'Kernel', handle: 'kernel' })
    expect(view.parentId).toBe('c0')
  })

  it('says whether a comment was saved from the conversation', () => {
    const row = { id: 'c1', taskId: 't1', authorType: 'USER', agentId: null, userId: 'u1', runId: null, content: 'kept', parentId: null, createdAt: at, agent: null } as const
    expect(taskCommentView({ ...row, savedFromConversation: true } as never, true).savedFromConversation).toBe(true)
    expect(taskCommentView({ ...row, savedFromConversation: false } as never, true).savedFromConversation).toBe(false)
  })

  it("carries the task model's fields: its type, column and rank once it has them, its state and execution state", () => {
    const bare = taskFields(taskRow(), true, NONE)
    expect(bare).toMatchObject({ state: 'BACKLOG', executionState: 'NOT_STARTED' })
    expect(bare).not.toHaveProperty('typeId')
    expect(bare).not.toHaveProperty('columnId')
    expect(bare).not.toHaveProperty('rank')
    expect(taskFields(taskRow({ typeId: 'ty', columnId: 'co', rank: 'i', state: 'TODO', executionState: 'WAITING' }), true, NONE))
      .toMatchObject({ typeId: 'ty', columnId: 'co', rank: 'i', state: 'TODO', executionState: 'WAITING' })
  })

  it("carries the task's model choice", () => {
    expect(taskFields(taskRow({ modelChoice: 'fast' }), true, NONE).modelChoice).toBe('fast')
    expect(taskFields(taskRow(), true, NONE).modelChoice).toBeNull()
  })
})

describe("a task on no board and a board as a saved view, as a client is given them @SC-1142", () => {
  it('names no board on a task', () => {
    expect(taskFields(taskRow(), true, NONE)).not.toHaveProperty('boardId')
    expect(taskFields(taskRow(), true, NONE)).not.toHaveProperty('column')
  })

  it('says what a saved board shows', () => {
    const board: Board = {
      id: 'b2', name: 'Bugs', projectId: 'p1', createdAt: at, updatedAt: at,
      view: 'TYPE', typeId: 't1', fieldId: null, filter: { sprint: { current: true }, other: 1 },
    }
    expect(boardFields(board)).toEqual({
      id: 'b2', name: 'Bugs', projectId: 'p1', kind: 'WORKFLOW', archivedAt: null,
      createdAt: at, updatedAt: at, view: { kind: 'TYPE', typeId: 't1', fieldId: null, filter: { sprint: { current: true } } },
    })
  })
})
