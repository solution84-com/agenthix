/**
 * get_roadmap in a conversation (access.md A13; adr-0206): its reply is marked with every project it was drawn from, and it
 * is refused whole where someone reading could not open one of them. A Planner is given the tasks alone, in a chat only
 * they are in. The tool, its marks and the reading rule are real.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../../test/db'
import { createProject } from '../../../test/factories'
import type { TurnCapability } from '../../../conversations/contract'
import { toolsForPart } from '../../../conversations/coordinator/partTools'
import { partFilterOf } from '../../../conversations/members/parts'
import { toolAdapter } from '../../../conversations/tools/toolAdapter'
import { turnOf } from './callers'
import { freshWorld, type ProjectWorld } from './world'

let w: ProjectWorld
const id = (who: 'viewer' | 'planner' | 'outsider' | 'admin') => w.people[who].id
const tasks = () => `tasks:${w.project.id}`
const work = () => `project:${w.project.id}`
beforeEach(async () => { w = await freshWorld() })

/** The call as a turn in the conversation's main part makes it. */
async function ask(turn: TurnCapability, name: string, input: object) {
  const tools = toolsForPart(toolAdapter, await partFilterOf(turn.conversationId))
  return tools.call(turn, { id: `${name}-call`, name, input } as never, { waitLimitMs: 20_000, signal: new AbortController().signal } as never)
}

const placesOf = (said: Awaited<ReturnType<typeof ask>>): readonly string[] => ('sourcePlaces' in said ? said.sourcePlaces ?? [] : [])

/** The roadmap draws the big pieces alone, so what is looked for in it is one. */
const epicOf = async (projectId: string) => (await prisma.taskType.upsert({ where: { projectId_name: { projectId, name: 'Epic' } }, create: { projectId, name: 'Epic', kind: 'EPIC' }, update: {} })).id

describe('get_roadmap that names no project @SC-2434 @SC-2394', () => {
  async function joined() {
    const second = await createProject({ name: 'Second', key: 'SECOND', accessLevel: 'PRIVATE' })
    await prisma.projectMember.create({ data: { projectId: second.id, userId: id('admin'), role: 'MEMBER' } as never })
    const day = await prisma.milestone.create({ data: { projectId: w.project.id, number: 900, name: 'World day', date: new Date('2027-05-01') } })
    await prisma.task.update({ where: { id: w.idle.id }, data: { milestoneId: day.id, title: 'World idle', typeId: await epicOf(w.project.id) } })
    await prisma.task.create({ data: { projectId: second.id, number: 1, title: 'Second only', typeId: await epicOf(second.id), milestoneId: day.id, onBehalfOfUserId: id('admin') } as never })
    return second
  }
  it('is refused whole where someone reading could not open a project it would draw on, and marks every one in a chat of one\'s own', async () => {
    const second = await joined()
    const shared = await ask(await turnOf([id('admin'), id('outsider')], id('admin'), w), 'get_roadmap', {})
    expect(shared.status).toBe('refused')
    expect(JSON.stringify(shared)).not.toMatch(/World day|World idle|Second only/)
    const own = await ask(await turnOf([id('admin')], id('admin'), w), 'get_roadmap', {})
    expect(JSON.stringify(own)).toContain('Second only')
    expect(placesOf(own)).toEqual(expect.arrayContaining([work(), `project:${second.id}`]))
  })
  it('gives a Planner nothing of the project where others are in it, and marks the tasks alone in their own chat', async () => {
    await joined()
    const shared = await ask(await turnOf([id('outsider'), id('planner')], id('planner'), w), 'get_roadmap', {})
    expect(JSON.stringify(shared)).not.toMatch(/World day|World idle|Second/)
    const own = await ask(await turnOf([id('planner')], id('planner'), w), 'get_roadmap', {})
    expect(JSON.stringify(own)).toContain('World idle')
    expect(JSON.stringify(own)).not.toContain('Second')
    expect(placesOf(own)).toEqual(expect.arrayContaining([tasks()]))
    expect(placesOf(own)).not.toContain(work())
  })
})
