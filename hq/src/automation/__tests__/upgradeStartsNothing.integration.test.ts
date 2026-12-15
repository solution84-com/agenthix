/**
 * Any type of task runs from this version on, an epic included, and the upgrade to it starts nothing (records.md RM15):
 * the migration's own SQL, run over what an installation may hold, then everything that starts a run by itself.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { addTask, agentInProject } from '../../agents/__tests__/taskRunFixtures'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { claimNext } from '../../agents/taskSlotClaim'
import * as taskRunnerFake from '../../test/fakes/TaskRunner'
import { startSchedulesDue } from '../scheduledStart'

const MIGRATION = resolve(__dirname, '../../../migrations/20261213130100_planning_after_new_values/migration.sql')
// Only its part that reworks a task's start and line: the others add what a migrated test database already has.
const PART = /^-- ── parent_everywhere$([\s\S]*?)(?=^-- ── |(?![\s\S]))/m

async function upgrade() {
  const statements = readFileSync(MIGRATION, 'utf8').match(PART)![1].replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)
  expect(statements.length).toBeGreaterThan(2)
  for (const sql of statements) await prisma.$executeRawUnsafe(sql)
}

describe('the upgrade after which an epic may run @SC-2425', () => {
  it('starts none: not at a start time it kept, nor from the line it was left in; another task goes on as it was', async () => {
    const where = await agentInProject()
    const at = new Date('2026-10-03T09:00:00Z')
    const due = await addTask(where, { epic: true, scheduleAt: at, scheduleNextDueAt: at })
    const inLine = await addTask(where, { epic: true, runState: 'RUN_QUEUED', executionState: 'WAITING', runStartedBy: 'person', rank: 'a' })
    const task = await addTask(where, { runState: 'RUN_QUEUED', executionState: 'WAITING', runStartedBy: 'person', rank: 'b' })
    await upgrade()
    expect(await startSchedulesDue(new Date('2026-10-03T09:00:20Z'))).toBe(0)
    expect(taskRunnerFake.startedTasks).toEqual([])
    expect((await claimNext(where.agent.id, where.project.id))?.id).toBe(task.id)
    for (const id of [due.id, inLine.id]) {
      expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject({ runState: 'RUN_NONE', executionState: 'NOT_STARTED', scheduleNextDueAt: null })
    }
  })
})
