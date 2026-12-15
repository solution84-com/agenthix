/**
 * What is sent to a person's own room (access.md A7, A8). Nobody asks for it, so AS1's calls don't see it: each event is
 * sent here for a project with a Viewer and a Planner, and the files that may send one are listed, so a new one is
 * decided. And a room is asked about again once it is joined.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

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
vi.mock('../../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../../storage/workspaceStore')
  const { workspaceRow } = await import('./world')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => workspaceRow(id)) }
})

import { prisma } from '../../../test/db'
import { emitWorkflowRunChanged } from '../../../workflows/runsLive'
import { joinChecked } from '../../roomAccess'
import { emitRunChanged } from '../../runEvents'
import { freshWorld } from './world'

afterEach(() => { delete (globalThis as { __wasp_io__?: unknown }).__wasp_io__ })

/** Where everything went, by room. */
function listening(): string[] {
  const rooms: string[] = []
  ;(globalThis as { __wasp_io__?: unknown }).__wasp_io__ = { to: (room: string) => ({ emit: () => rooms.push(room) }) }
  return rooms
}

it("a run changing is told to who reads the project's work, a task's and a workflow's alike @AS1", async () => {
  const w = await freshWorld()
  const works = [`person:${w.people.admin.id}`, `person:${w.member.id}`].sort()
  const rooms = listening()
  await emitRunChanged(w.session.id, 'world-run', 'RUNNING')
  expect(rooms.sort()).toEqual(works)
  const run = await prisma.workflowRun.findUniqueOrThrow({ where: { id: w.workflowRun.id } })
  const workflow = listening()
  await emitWorkflowRunChanged({ ...run, agentRunId: null })
  expect(workflow.filter(r => r.startsWith('person:')).sort()).toEqual(works)
})

describe("what may send to a person's own room", () => {
  const SRC = path.resolve(__dirname, '../../..')
  const MAY_SEND: Record<string, string> = {
    'server/personEvents.ts': 'the sending itself; a notification says only that the list changed, and the list is read through its own checks',
    'server/runEvents.ts': "a run's change, to who reads its session",
    'workflows/runsLive.ts': "a workflow's run, to who reads its place's work",
    'server/partsChanged.ts': 'the ids of conversations the person is in, to read their parts again',
    'server/dashboard/debouncedPush.ts': 'to everyone, with nothing in it: what needs them may have changed',
    'server/clientEvents.ts': 'a person joining their own room',
  }
  it('is each of these, for a reason @AS1', () => {
    const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
      const full = path.join(dir, e.name)
      return e.isDirectory() ? (e.name === '__tests__' || full === path.join(SRC, 'test') ? [] : files(full)) : /\.tsx?$/.test(e.name) ? [full] : []
    })
    const found = files(SRC).filter(f => /\b(emitToPeople|emitToPerson|personRoom)\(|\.to\(`person:/.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(SRC, f).split(path.sep).join('/'))
    expect(found.sort()).toEqual(Object.keys(MAY_SEND).sort())
  })
})

describe('joining a room @AS4 @SC-2390', () => {
  const socket = () => { const rooms = new Set<string>(); return { rooms, join: (r: string) => rooms.add(r), leave: (r: string) => rooms.delete(r) } }
  it('asks again once in it, so access that ended meanwhile leaves nobody behind', async () => {
    const answers = [true, false]
    const s = socket()
    expect(await joinChecked(s, 'task:t', async () => answers.shift()!)).toBe(false)
    expect([...s.rooms]).toEqual([])
    expect(await joinChecked(s, 'task:t', async () => true)).toBe(true)
    expect([...s.rooms]).toEqual(['task:t'])
  })
})
