/**
 * A key or a name turned into a project or a task (spaces spec S13, SR2): start_work and create_task find a project,
 * and every tool finds a task, only where the person can see it. One they can't see answers exactly as a key or name
 * that names nothing, and a name several projects share lists only the ones they can see. The project's own member
 * finds it, so each answer is shown to depend on who asks.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { createProject, joinProjectAs } from '../../test/factories'
import { proofWorld, addHiddenProject, SENTINEL } from './spacesProofWorld'
import { admitToBoundary, placesNamed } from '../../conversations/work/boundaries'
import { boundaryName } from '../../conversations/coordinator/continuationChecks'
import { projectIdFor } from '../../conversations/work/tasks/createTaskTool'
import { taskIdFor, withTaskId } from '../../server/controlplane/taskKey'
import { withProjectId } from '../../server/controlplane/projectKey'
import { callOperation } from '../../server/controlplane/operations'
import { connectionCaller } from '../../shared/testing/connectionCaller'
import { chatCtx } from '../../server/controlplane/__tests__/controlPlaneFixtures'
import { answererRefusal } from '../../conversations/work/toolCalls/requests'
import { prisma } from '../../test/db'

beforeEach(() => {
  channel.isOnline.mockReset().mockReturnValue(false)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

/** An answer with the words asked for taken out, so two answers to different words compare. */
const without = (answer: unknown, words: string) => JSON.stringify(answer).split(words).join('<words>')

/** What a call answered, or how it was refused: the code and the words. */
const answerOf = (call: Promise<unknown>) => call.then(v => ({ answered: v }), (e: Error & { code?: string }) => `${e.code}: ${e.message}`)

async function world() {
  const w = await proofWorld()
  const hidden = await addHiddenProject(w)
  const { sam, mo, dana, ari, robin } = w.people
  return { w, hidden, outside: { sam, mo, dana, ari, robin } }
}

describe('a project a person cannot see is found by no key and no name (S13) @SC-2300', () => {
  it('start_work finds nothing by its key or its name, as for words that name no project', async () => {
    const { w, hidden, outside } = await world()
    for (const [who, person] of Object.entries(outside)) {
      for (const words of ['ZQHD', 'zqhd', `${SENTINEL} audit`, `the ${SENTINEL} audit project`]) {
        expect(await placesNamed(person.id, words), `${who}: ${words}`).toEqual([])
      }
    }
    expect(await placesNamed(w.people.auditor.id, 'zqhd')).toEqual([expect.objectContaining({ id: hidden.id, name: `${SENTINEL} audit` })])
    expect(await placesNamed(outside.ari.id, 'EXPH')).toEqual([expect.objectContaining({ name: 'Expense handbook' })])
  })

  it('create_task answers its key, its name and its id as it answers ones that name no project', async () => {
    const { w, hidden, outside } = await world()
    for (const [who, person] of Object.entries(outside)) {
      expect(without(await projectIdFor(person.id, 'ZQHD'), 'ZQHD'), who).toBe(without(await projectIdFor(person.id, 'ZQXX'), 'ZQXX'))
      expect(without(await projectIdFor(person.id, `${SENTINEL} audit`), `${SENTINEL} audit`), who)
        .toBe(without(await projectIdFor(person.id, 'Nothing here'), 'Nothing here'))
      expect(without(await projectIdFor(person.id, hidden.id), hidden.id), who).toBe(without(await projectIdFor(person.id, 'no-such-id'), 'no-such-id'))
    }
    expect(await projectIdFor(w.people.auditor.id, 'ZQHD')).toEqual({ projectId: hidden.id })
    expect(await projectIdFor(w.people.auditor.id, hidden.id)).toEqual({ projectId: hidden.id })
  })

  it('a name several projects share lists only the ones the person can see', async () => {
    const { w, outside } = await world()
    const twin = (key: string, accessLevel: string) => createProject({ name: `${SENTINEL} twin`, key, accessLevel, spaceId: w.spaces.finance.id })
    const closed = await twin('ZQTA', 'PRIVATE')
    await twin('ZQTB', 'OPEN')
    await twin('ZQTC', 'OPEN')
    await joinProjectAs(closed.id, w.people.auditor.id, 'ADMIN')

    const refusal = await projectIdFor(outside.ari.id, `${SENTINEL} twin`)
    expect(refusal).toEqual({ refusal: expect.stringContaining('ZQTB') })
    expect(JSON.stringify(refusal)).toContain('ZQTC')
    expect(JSON.stringify(refusal)).not.toContain('ZQTA')
    expect((await placesNamed(outside.ari.id, `${SENTINEL} twin`)).map(p => p.key)).toEqual(['ZQTB', 'ZQTC'])
    // Their own is the one meant, for the person in it.
    expect((await placesNamed(w.people.auditor.id, `${SENTINEL} twin`)).map(p => p.key)).toEqual(['ZQTA'])
  })

  it('refusing work there names the project only to someone who can see it', async () => {
    const { w, hidden, outside } = await world()
    const boundary = { key: hidden.id, type: 'project' as const, id: hidden.id, name: await boundaryName('project', hidden.id) }
    for (const [who, person] of Object.entries(outside)) {
      const admitted = await admitToBoundary({ personId: person.id, agentId: w.agent.id, boundary, tool: 'start_work' })
      expect(admitted.ok, who).toBe(false)
      expect(JSON.stringify(admitted), who).not.toContain(SENTINEL)
    }
    const open = { key: 'EXPH', type: 'project' as const, id: w.projects.handbook.id, name: 'Expense handbook' }
    expect(await admitToBoundary({ personId: outside.ari.id, agentId: w.agent.id, boundary: open, tool: 'start_work' }))
      .toEqual({ ok: false, reason: "you're not a member of Expense handbook" })
  })
})

describe('a task in a project a person cannot see is found by no key (S13) @SC-2300', () => {
  it('answers its key exactly as a key that names no task', async () => {
    const { w, outside } = await world()
    for (const [who, person] of Object.entries(outside)) {
      for (const [key, none] of [['ZQHD-1', 'ZQHD-9'], ['zqhd-2', 'zqhd-9']]) {
        expect(without(await taskIdFor(key!, person.id), key!), who).toBe(without(await taskIdFor(none!, person.id), none!))
        const asked = await withTaskId({ taskId: key }, person.id).catch((e: Error & { code?: string }) => `${e.code}: ${e.message}`)
        const unknown = await withTaskId({ taskId: none }, person.id).catch((e: Error & { code?: string }) => `${e.code}: ${e.message}`)
        expect(without(asked, key!), who).toBe(without(unknown, none!))
      }
    }
    expect(await taskIdFor('ZQHD-1', w.people.auditor.id)).toEqual({ taskId: expect.any(String) })
  })
})

/** Every control-plane tool that takes a project by its key, with arguments that reach its checks. */
const PROJECT_KEY_TOOLS: Array<[string, (key: string, w: { agent: { id: string } }) => Record<string, unknown>]> = [
  ['list_tasks', key => ({ projectId: key })],
  ['create_task', key => ({ projectId: key, title: 'A task' })],
  ['list_boards', key => ({ projectId: key })],
  ['get_board', key => ({ projectId: key, kind: 'STATE' })],
  ['create_board', key => ({ projectId: key, name: 'A board', kind: 'STATE' })],
  ['finish_sprint', key => ({ projectId: key })],
  ['start_sprint', key => ({ projectId: key })],
  ['create_routine', (key, w) => ({ projectId: key, title: 'A routine', agentId: w.agent.id, instructions: 'Do it', cron: '0 9 * * 1' })],
  ['list_milestones', key => ({ projectId: key })],
  ['create_milestone', key => ({ projectId: key, name: 'A milestone', date: '2027-01-01' })],
]

describe('a project key names a project to a tool only where the person can see it (S13) @SC-2300', () => {
  it('is left as words that name nothing for someone who cannot see the project, and becomes its id for its member', async () => {
    const { w, hidden, outside } = await world()
    for (const [who, person] of Object.entries(outside)) {
      for (const key of ['ZQHD', 'zqhd']) expect(await withProjectId({ projectId: key }, person.id), who).toEqual({ projectId: key })
    }
    expect(await withProjectId({ projectId: 'zqhd' }, null)).toEqual({ projectId: 'zqhd' })
    expect(await withProjectId({ projectId: 'zqhd' }, w.people.auditor.id)).toEqual({ projectId: hidden.id })
    // A project open to them is found by its key, though they are not in it.
    expect(await withProjectId({ projectId: 'exph' }, outside.ari.id)).toEqual({ projectId: w.projects.handbook.id })
  })

  it('every tool that takes one answers its key exactly as a key that names no project, by a connection and a chat', async () => {
    const { w, outside } = await world()
    for (const person of Object.values(outside)) {
      await prisma.agentSession.create({ data: { id: `s-${person.id}`, userId: person.id, agentId: w.agent.id, sessionType: 'chat' } })
    }
    for (const [who, person] of Object.entries(outside)) {
      const role = who === 'robin' ? 'ADMIN' : 'MEMBER'
      const callers = {
        connection: connectionCaller({ userId: person.id, role }),
        chat: chatCtx(person.id, role, { agentId: w.agent.id, sessionId: `s-${person.id}` }),
      }
      for (const [via, ctx] of Object.entries(callers)) {
        for (const [tool, args] of PROJECT_KEY_TOOLS) {
          const asked = await answerOf(callOperation(tool, ctx, args('ZQHD', w)))
          const unknown = await answerOf(callOperation(tool, ctx, args('ZQXX', w)))
          expect(without(asked, 'ZQHD'), `${who} ${via} ${tool}`).toBe(without(unknown, 'ZQXX'))
          expect(JSON.stringify(asked), `${who} ${via} ${tool}`).not.toContain(SENTINEL)
        }
      }
    }
    // Its member reaches it by the key, so the answers above depend on who asks.
    expect(await answerOf(callOperation('list_milestones', connectionCaller({ userId: w.people.auditor.id, role: 'MEMBER' }), { projectId: 'zqhd' })))
      .toEqual({ answered: expect.anything() })
  }, 20_000) // many tools, two callers each: slow under a loaded machine
})

describe('answering a request names the project only to someone who can see it (S13) @SC-2300', () => {
  it("refuses an answerer outside a project they can't see without its name, and names one they can see", async () => {
    const { w, hidden, outside } = await world()
    const asked = (projectId: string) => ({ kind: 'TOOL', toolName: 'create_task', boundaryType: 'project' as const, boundaryId: projectId })
    for (const [who, person] of Object.entries(outside)) {
      const refusal = await answererRefusal(asked(hidden.id), person.id, w.agent.id)
      expect(refusal, who).toBe("you can't work in that project, so you can't answer for it")
    }
    expect(await answererRefusal(asked(w.projects.handbook.id), outside.ari.id, w.agent.id))
      .toBe("you can't work in Expense handbook, so you can't answer for it")
    expect(await answererRefusal(asked(hidden.id), w.people.auditor.id, null)).toBeNull()
  })
})
