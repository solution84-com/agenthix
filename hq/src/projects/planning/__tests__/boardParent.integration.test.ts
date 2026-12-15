/** The parent a saved board's filter names: one its maker can open, named to a reader as a task's own parent is (access.md A3, A14). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))

import { prisma } from '../../../test/db'
import { createBoardOp, listBoardsOp } from '../../../server/controlplane/boardOps'
import type { CallerContext } from '../../../server/controlplane/types'
import { saveBoardView, updateBoardView } from '../../boardViewOperations'
import { ctx } from '../../__tests__/projectsHarness'
import { planWorld, refusal } from './planWorld'

const connection = (userId: string) =>
  ({ kind: 'connection', connection: { connectionId: 'c', userId, role: 'MEMBER', groups: new Set(), projectIds: null } }) as unknown as CallerContext

async function world() {
  const w = await planWorld()
  const oven = await w.task(w.ovens.id, 'Secret oven', { planFinish: new Date('2027-03-17') })
  const open = await w.task(w.bakery.id, 'Open the shop')
  const save = (who: { id: string }, parentId: string, name = 'Mine') => saveBoardView({ projectId: w.bakery.id, name, kind: 'STATE', filter: { parentId } }, ctx(who))
  const listed = async () => JSON.stringify((await listBoardsOp(connection(w.baker.id), { projectId: w.bakery.id })).boards.filter(b => !b.builtIn))
  return { ...w, oven, open, save, listed }
}

describe("a board's parent @SC-2423", () => {
  it("is one its maker can open: any other is as one that isn't there, on a new board and on a changed one", async () => {
    const w = await world()
    const missing = await refusal(w.save(w.baker, 'no-such-task'))
    expect(missing?.[0]).toBe(404)
    expect(await refusal(w.save(w.baker, w.oven.id))).toEqual(missing)
    const mine = await w.save(w.baker, w.open.id)
    for (const parentId of ['no-such-task', w.oven.id]) expect(await refusal(updateBoardView({ boardId: mine.id, filter: { parentId } }, ctx(w.baker)))).toEqual(missing)
    expect(await prisma.board.findMany({ select: { filter: true } })).toEqual([{ filter: { parentId: w.open.id } }])
    await expect(createBoardOp(connection(w.baker.id), { projectId: w.bakery.id, name: 'By a tool', kind: 'STATE', parent: w.oven.id } as never)).rejects.toMatchObject({ code: 'not_found' })
  })

  it('that is on the board already stays when someone who can\'t open it changes the rest', async () => {
    const w = await world()
    const theirs = await w.save(w.owner, w.oven.id)
    await updateBoardView({ boardId: theirs.id, name: 'Renamed', filter: { parentId: w.oven.id, sprint: { current: true } } }, ctx(w.baker))
    expect(await prisma.board.findUnique({ where: { id: theirs.id } })).toMatchObject({ name: 'Renamed', filter: { parentId: w.oven.id, sprint: { current: true } } })
  })

  it("is named to who can't open it only while a task of the project is under it", async () => {
    const w = await world()
    await w.save(w.owner, w.oven.id)
    expect(await w.listed()).toContain('"filter":{"parent":null}')
    expect(await w.listed()).not.toContain('Secret oven')
    await prisma.task.update({ where: { id: w.open.id }, data: { parentId: w.oven.id } })
    expect(await w.listed()).toContain('"filter":{"parent":{"title":"Secret oven","due":"2027-03-17"}}')
    expect(await w.listed()).not.toContain(w.oven.id)
  })
})
