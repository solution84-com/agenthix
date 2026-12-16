/**
 * Starting a sprint, against the real test DB: finishing one starts none, so a person starts the next. Start begins a
 * planned sprint, the next by default, only while none is in progress; two at once start one. With none in progress
 * the series can still be planned ahead and change its length.
 */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, readerOf } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import {
  addNextSprint, finishProjectSprint, NO_SPRINTS, NONE_PLANNED, setSprintLength, SPRINT_FINISHED, SPRINT_NOT_FOUND,
  startProjectSprint, startSprints,
} from '../projectSprintService'
import { readProjectSprints } from '../projectSprintView'
import { currentSprintId } from '../boardViewService'

const day = (s: string) => new Date(`${s}T00:00:00.000Z`)

async function finishedOne() {
  const p = await createProject()
  const s1 = await startSprints(p.id, { startDate: day('2026-11-03'), days: 14 })
  const { next } = await finishProjectSprint(p.id, 'none')
  return { p, s1, next }
}

describe('starting a sprint', () => {
  it('after a finish none is in progress until someone starts the next, which keeps its planned dates', async () => {
    const { p, next } = await finishedOne()
    expect(await currentSprintId(p.id)).toBeNull()
    const before = await readProjectSprints(p.id, readerOf(), day('2026-11-18'))
    expect(before).toMatchObject({ current: null, upcoming: [{ id: next.id, status: 'upcoming' }], mayPlanAhead: true })
    const started = await startProjectSprint(p.id)
    expect(started).toMatchObject({ id: next.id, number: 2, startedAt: expect.any(Date), startDate: day('2026-11-17'), finishDate: day('2026-11-30') })
    expect(await currentSprintId(p.id)).toBe(next.id)
    expect((await readProjectSprints(p.id, readerOf(), day('2026-11-18'))).current).toMatchObject({ number: 2, status: 'current' })
  })

  it('starts a chosen planned sprint, and refuses while one is in progress, changing nothing', async () => {
    const { p } = await finishedOne()
    const s3 = await addNextSprint(p.id)
    await startProjectSprint(p.id, s3.id)
    expect(await currentSprintId(p.id)).toBe(s3.id)
    await expect(startProjectSprint(p.id)).rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/^Sprint 3 is in progress: .*Nothing was changed\.$/) })
    expect(await prisma.sprint.count({ where: { projectId: p.id, startedAt: { not: null }, finishedAt: null } })).toBe(1)
  })

  it('two starts at once start one', async () => {
    const { p } = await finishedOne()
    const outcomes = await Promise.allSettled([startProjectSprint(p.id), startProjectSprint(p.id)])
    expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1)
    expect(outcomes.find(o => o.status === 'rejected')).toMatchObject({ reason: { statusCode: 409 } })
  })

  it("refuses a finished sprint, another project's, and a start with nothing planned or no sprints", async () => {
    const { p, s1 } = await finishedOne()
    await expect(startProjectSprint(p.id, s1.id)).rejects.toMatchObject({ statusCode: 409, message: SPRINT_FINISHED })
    const other = await finishedOne()
    await expect(startProjectSprint(p.id, other.next.id)).rejects.toMatchObject({ statusCode: 404, message: SPRINT_NOT_FOUND })
    await startProjectSprint(p.id)
    await finishProjectSprint(p.id, 'none')
    await prisma.sprint.deleteMany({ where: { projectId: p.id, startedAt: null } })
    await expect(startProjectSprint(p.id)).rejects.toMatchObject({ statusCode: 409, message: NONE_PLANNED })
    const empty = await createProject()
    await expect(startProjectSprint(empty.id)).rejects.toMatchObject({ statusCode: 409, message: NO_SPRINTS })
  })

  it('with none in progress, a new length re-lays the planned sprints after the last finished one', async () => {
    const { p } = await finishedOne()
    const series = await setSprintLength(p.id, 7)
    expect(series.filter(s => s.number > 1).map(s => [s.number, s.startDate, s.finishDate])).toEqual([[2, day('2026-11-17'), day('2026-11-23')]])
  })
})
