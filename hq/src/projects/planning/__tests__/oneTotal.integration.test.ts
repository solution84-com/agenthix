/** A milestone has one total (roadmap.md RD5): the roadmap, the Overview, its page and the agent's tool say the same, to everyone it is told to. */
import { expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { joinProjectAs } from '../../../test/factories'
import { getRoadmapOp } from '../../../server/controlplane/roadmapOp'
import type { CallerContext } from '../../../server/controlplane/types'
import { getMilestoneByKey } from '../milestoneReads'
import { getProjectOverview } from '../overviewRead'
import { getRoadmap } from '../roadmapRead'
import type { Roadmap } from '../roadmapTypes'
import { as, planWorld } from './planWorld'

const connection = (userId: string, projectIds: string[] | null = null) =>
  ({ kind: 'connection', connection: { id: 'c', userId, role: 'MEMBER', projectIds, groups: ['read'] } }) as never as CallerContext

const every = (r: Roadmap) => r.groups.flatMap(g => g.sections)

it('whoever asks, wherever and however it is filtered, the total and what is at risk are the same, and the split adds up to it @SC-2431', async () => {
  const w = await planWorld()
  await joinProjectAs(w.ovens.id, w.outsider.id, 'VIEWER')
  const day = await w.milestone(w.bakery.id, 'Opening day'), late = { planFinish: new Date('2027-06-01') }
  const open = await w.task(w.bakery.id, 'Open the shop', { milestoneId: day.id })
  const oven = await w.task(w.ovens.id, 'Oven', { parentId: open.id, ...late })
  await w.task(w.vans.id, 'Van', { parentId: oven.id, state: 'DONE', ...late })
  await w.task(w.vans.id, 'Van round', { milestoneId: day.id, ...late })
  await w.task(w.vans.id, 'Given up', { milestoneId: day.id, archived: true, ...late })
  const total = { done: 1, total: 4, atRisk: 2 }
  for (const [who, projects] of [[w.owner, [w.bakery, w.ovens, w.vans]], [w.baker, [w.bakery]], [w.outsider, [w.ovens]]] as const) {
    expect(every(await getRoadmap(undefined, as(who))).map(s => s.total)).toEqual([total])
    for (const p of projects) {
      const own = every(await getRoadmap({ projectId: p.id, statuses: ['DONE:Done'] }, as(who)))
      expect(own.map(s => s.total)).toEqual([total])
      const { here, others } = own[0]!.split!
      expect([here!.done + others!.done, here!.total + others!.total]).toEqual([1, 4])
      expect((await getProjectOverview({ projectId: p.id }, as(who))).milestones).toMatchObject(p === w.bakery ? { ours: [{ total, split: own[0]!.split }], others: [] } : { ours: [], others: [{ total, split: own[0]!.split }] })
      for (const ask of [getRoadmapOp(connection(who.id), { projectId: p.id }), getRoadmapOp(connection(who.id, [p.id]), {})]) expect((await ask).milestones).toMatchObject([total])
    }
  }
  expect((await getMilestoneByKey({ milestoneKey: `BAKE-${day.number}` }, as(w.baker))).total).toEqual(total)
})
