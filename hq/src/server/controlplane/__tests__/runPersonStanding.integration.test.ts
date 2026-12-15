/**
 * An agent's act on the data path checks, at each call, that the person its run is for may still work in the run's
 * project (adr-0101, adr-0102; spaces spec S18): a Member's run acts, a Viewer's or a removed person's is refused, and
 * a person made a Viewer or taken out mid-run stops the run's next act. Here `set_result` and `attachment_copy`; the
 * code-work and app tools are tested beside them (branches/, livePreviews/).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../../test/db'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))

import * as siteStore from '../../../test/fakes/siteRuntimeStore'
import { callOperation } from '../operations'
import { expectForbidden, runCtx, seedWorld, setProjectRole, type World } from './controlPlaneFixtures'

const SITE = 'site-local'
let w: World

beforeEach(async () => {
  w = await seedWorld()
  await prisma.agentSession.create({ data: { id: 'task-s', userId: w.member.id, agentId: w.agentId, sessionType: 'task', taskId: w.task.id } })
  siteStore.addRun(SITE, { id: 'run-1', sessionId: 'task-s', taskId: w.task.id, status: 'RUNNING' })
})

const taskRun = () => runCtx(w.project.id, { sessionId: 'task-s' })
const setResult = (result: string) => callOperation('set_result', taskRun(), { result, runId: 'run-1' })
const removeMember = () => prisma.projectMember.delete({ where: { projectId_userId: { projectId: w.project.id, userId: w.member.id } } })
const results = () => prisma.runResult.findMany({ select: { result: true } })

describe("set_result checks that the run's person may work in its project, at each call", () => {
  it("a Member's run states its result", async () => {
    await expect(setResult('Done')).resolves.toMatchObject({ success: true })
    expect(await results()).toEqual([{ result: 'Done' }])
  })

  it("a Viewer's run is refused, and nothing is written", async () => {
    await setProjectRole(w.project.id, w.member.id, 'VIEWER')
    const err = await expectForbidden(setResult('Done'))
    expect(err.message).toMatch(/not a member of this project.*Nothing was changed\./)
    expect(await results()).toEqual([])
  })

  it("the run of a person taken out of the project is refused, and nothing is written", async () => {
    await removeMember()
    await expectForbidden(setResult('Done'))
    expect(await results()).toEqual([])
  })

  it('a run in a closed project is refused, in words that say it is closed', async () => {
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })
    const err = await expectForbidden(setResult('Done'))
    expect(err.message).toContain('This project is closed')
    expect(await results()).toEqual([])
  })

  it.each([
    ['made a Viewer', () => setProjectRole(w.project.id, w.member.id, 'VIEWER')],
    ['taken out of the project', removeMember],
  ])('a person %s between two calls stops the next one', async (_what, change) => {
    await setResult('Half done')
    await change()
    await expectForbidden(setResult('Done'))
    expect(await results()).toEqual([{ result: 'Half done' }])
  })
})

describe("attachment_copy checks that the run's person may work in its project, at each call", () => {
  const copy = () => callOperation('attachment_copy', taskRun(), { id: '20261124T101200456Z-3f2e1d0c', to: 'files/reports', runId: 'run-1' })

  it("a Member's run goes on to the tool's own checks", async () => {
    const err = await expectForbidden(copy())
    expect(err.message).toContain('attachment_copy is for work a conversation handed to you')
  })

  it.each([
    ['its Viewer', () => setProjectRole(w.project.id, w.member.id, 'VIEWER')],
    ['taken out of it', removeMember],
  ])('the run of a person %s is refused before anything is read', async (_what, change) => {
    await change()
    const err = await expectForbidden(copy())
    expect(err.message).not.toContain('attachment_copy is for work a conversation handed to you')
    expect(err.message).toContain('Nothing was changed.')
  })
})
