/**
 * The routine that writes a status update, against the real test database: none until it is turned on, one however often
 * that is pressed, written by an agent that may write, for the person who turned it on, and nobody else's to see.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../test/db'
import { createAgent, createProject, createUserWithRole, joinProjectAs } from '../../test/factories'
import { updateRoutine } from '../../automation/routineActions'
import { getStatusRoutine, turnOnStatusRoutine } from '../statusRoutine'

const as = (id: string) => ({ user: { id }, entities: {} }) as never
const status = (p: Promise<unknown>) => p.then(() => 200, (e: { statusCode?: number }) => e.statusCode)
const timezone = 'Australia/Sydney'
const WRITES = [{ name: 'write_file', state: 'always' }]
const READS = [{ name: 'read_file', state: 'always' }, { name: 'write_file', state: 'never' }, { name: 'edit_file', state: 'never' }, { name: 'bash', state: 'never' }]

async function agentIn(projectId: string, name: string, allowedTools: unknown = WRITES) {
  const agent = await createAgent({ name, handle: name.toLowerCase(), allowedTools })
  await prisma.projectAgent.create({ data: { projectId, agentId: agent.id } })
  return agent
}

async function world() {
  const [avery, kai, viewer] = await Promise.all([1, 2, 3].map(() => createUserWithRole('MEMBER')))
  const project = await createProject({ accessLevel: 'PRIVATE' })
  await joinProjectAs(project.id, avery!.id, 'MEMBER')
  await joinProjectAs(project.id, kai!.id, 'MEMBER')
  await joinProjectAs(project.id, viewer!.id, 'VIEWER')
  return { avery: avery!.id, kai: kai!.id, viewer: viewer!.id, projectId: project.id }
}

describe("a project's @SC-2668", () => {
  it('is off until one press, which makes it for the person who pressed', async () => {
    const { avery, projectId } = await world()
    const writer = await agentIn(projectId, 'Writer')
    expect(await getStatusRoutine({ projectId }, as(avery))).toMatchObject({ routine: null, writer: { id: writer.id }, mayChange: true })
    const { id } = await turnOnStatusRoutine({ projectId, timezone }, as(avery))
    expect(await prisma.routine.findUniqueOrThrow({ where: { id } })).toMatchObject({
      projectId, statusOf: `project:${projectId}`, agentId: writer.id, enabled: true, onBehalfOfUserId: avery, cron: '0 18 * * 1-5', timezone,
      instructions: expect.stringContaining('write_status'),
    })
    expect(await getStatusRoutine({ projectId }, as(avery))).toMatchObject({ routine: { id, enabled: true, agent: { name: 'Writer' } } })
  })

  it('is made once by two presses at once, and turned on again rather than made again', async () => {
    const { avery, kai, projectId } = await world()
    await agentIn(projectId, 'Writer')
    const made = await Promise.all([avery, kai].map(p => turnOnStatusRoutine({ projectId, timezone }, as(p))))
    expect(new Set(made.map(m => m.id)).size).toBe(1)
    await updateRoutine({ routineId: made[0]!.id, enabled: false }, as(avery))
    expect(await turnOnStatusRoutine({ projectId, timezone }, as(kai))).toEqual(made[0])
    expect(await prisma.routine.findMany({ where: { projectId } })).toMatchObject([{ enabled: true, onBehalfOfUserId: kai }])
  })

  it('is written by the default agent, unless it may only read', async () => {
    const { avery, projectId } = await world()
    await agentIn(projectId, 'First')
    const chosen = await agentIn(projectId, 'Chosen')
    await prisma.project.update({ where: { id: projectId }, data: { defaultAgentId: chosen.id } })
    expect((await getStatusRoutine({ projectId }, as(avery))).writer).toMatchObject({ name: 'Chosen' })
    await prisma.agent.update({ where: { id: chosen.id }, data: { allowedTools: READS } })
    expect((await getStatusRoutine({ projectId }, as(avery))).writer).toMatchObject({ name: 'First' })
  })

  it('says why nobody can write it, and makes nothing', async () => {
    const { avery, projectId } = await world()
    expect(await getStatusRoutine({ projectId }, as(avery))).toMatchObject({ writer: null, noWriter: 'none' })
    await agentIn(projectId, 'Reader', READS)
    expect(await getStatusRoutine({ projectId }, as(avery))).toMatchObject({ writer: null, noWriter: 'readOnly' })
    expect(await status(turnOnStatusRoutine({ projectId, timezone }, as(avery)))).toBe(400)
    expect(await prisma.routine.count()).toBe(0)
  })

  it('is not there for a Viewer, and is not turned on in a closed project', async () => {
    const { avery, viewer, projectId } = await world()
    await agentIn(projectId, 'Writer')
    expect(await status(getStatusRoutine({ projectId }, as(viewer)))).toBe(404)
    expect(await status(turnOnStatusRoutine({ projectId, timezone }, as(viewer)))).toBe(404)
    await prisma.project.update({ where: { id: projectId }, data: { closedAt: new Date() } })
    expect(await status(turnOnStatusRoutine({ projectId, timezone }, as(avery)))).toBe(403)
  })
})

it("a person's own is of their space, and theirs alone", async () => {
  const { avery, kai, projectId } = await world()
  await prisma.project.update({ where: { id: projectId }, data: { personalSpace: true, personalOwnerId: avery } })
  await agentIn(projectId, 'Writer')
  const { id } = await turnOnStatusRoutine({ timezone }, as(avery))
  expect(await prisma.routine.findUniqueOrThrow({ where: { id } })).toMatchObject({ projectId, statusOf: `person:${avery}` })
  expect(await getStatusRoutine({}, as(avery))).toMatchObject({ routine: { id } })
  for (const p of [avery, kai]) expect(await status(getStatusRoutine({ projectId }, as(p)))).toBe(404)
})
