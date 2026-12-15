/** A milestone whose project the reader can't see, opened at its address (roadmap.md RD10a; access.md A3, A14). */
import { expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { joinProjectAs } from '../../../test/factories'
import { getMilestoneActivity } from '../milestoneActivityRead'
import { milestoneAddress } from '../milestoneAddress'
import { getMilestoneElsewhere } from '../milestoneElsewhere'
import { deleteMilestone, releaseMilestone, takeOffMilestone, updateMilestone } from '../milestoneOperations'
import { getMilestoneByKey, getMilestoneOutOfSight } from '../milestoneReads'
import { getProjectOverview } from '../overviewRead'
import { getRoadmap } from '../roadmapRead'
import { as, planWorld, refusal } from './planWorld'

vi.mock('../../../server/dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../server/dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

async function world() {
  const w = await planWorld()
  const day = await w.milestone(w.ovens.id, 'Their day', { description: 'Classified', releasedById: w.owner.id })
  const move = await w.epic(w.bakery.id, 'Move the ovens', { milestoneId: day.id, planFinish: new Date('2027-05-03') })
  const sweep = await w.task(w.bakery.id, 'Sweep', { parentId: move.id, state: 'DONE' })
  const secret = await w.task(w.vans.id, 'Classified van', { milestoneId: day.id, state: 'DONE' })
  const address = milestoneAddress(day.id)
  return { ...w, day, move, sweep, secret, address, open: (who = w.baker) => getMilestoneElsewhere({ address }, as(who)) }
}

it('says its name, its date, whether it is released, its one total, the tasks they see and how many they can’t, and nothing else @AS7 @SC-2467', async () => {
  const w = await world()
  expect(await w.open()).toEqual({
    opensAs: null, name: 'Their day', date: '2027-05-01', released: false, total: { done: 2, total: 3, atRisk: 1 }, unseen: 1,
    tasks: { cards: [expect.objectContaining({ key: `BAKE-${w.move.number}`, title: 'Move the ovens', progress: { done: 1, total: 1 } })], ungrouped: [] }, ungroupedTasks: { done: 0, total: 0, atRisk: 0 },
  })
  await prisma.milestone.update({ where: { id: w.day.id }, data: { releasedAt: new Date('2027-05-09T10:00:00Z') } })
  const said = JSON.stringify(await w.open())
  expect(said).toContain('"released":true')
  for (const hidden of ['OVEN', 'Ovens', 'VAN', 'Classified', '2027-05-09', w.day.id, w.ovens.id, w.vans.id, w.secret.id, w.owner.id, 'Olive', w.address]) expect(said, hidden).not.toContain(hidden)
})

it('is at the address the roadmap and the Overview give, which holds neither its id, its key nor its project @AS7 @SC-2467', async () => {
  const w = await world()
  const [section] = (await getRoadmap({}, as(w.baker))).groups.flatMap(g => g.sections)
  expect(section!.milestone).toEqual({ name: 'Their day', date: '2027-05-01', released: false, address: w.address })
  expect(JSON.stringify(await getProjectOverview({ projectId: w.bakery.id }, as(w.baker)))).toContain(w.address)
  expect(w.address).toMatch(/^[0-9a-f]{32}$/)
  for (const part of [w.day.id, w.ovens.id].flatMap(id => [id, id.replaceAll('-', '')])) expect(w.address).not.toContain(part.slice(0, 8))
  // To who sees its project it has a key and no such address.
  expect(JSON.stringify(await getRoadmap({}, as(w.owner)))).not.toContain(w.address)
})

it('closes when the last task they see leaves it, or they lose the last project with one, as one that isn’t there @AS7 @AS8 @SC-2467', async () => {
  const w = await world()
  const missing = await refusal(getMilestoneElsewhere({ address: milestoneAddress('none') }, as(w.baker)))
  expect(missing).toEqual([404, 'Milestone not found'])
  for (const address of ['', 'x', w.day.id, `OVEN-${w.day.number}`, null, { contains: '' }]) expect(await refusal(getMilestoneElsewhere({ address: address as never }, as(w.baker)))).toEqual(missing)
  expect(await refusal(getMilestoneElsewhere(undefined, as(w.baker)))).toEqual(missing)
  expect(await refusal(w.open(w.outsider))).toEqual(missing)
  await prisma.task.update({ where: { id: w.move.id }, data: { milestoneId: null } })
  expect(await refusal(w.open())).toEqual(missing)
  // One still under it keeps it open.
  await prisma.task.update({ where: { id: w.sweep.id }, data: { milestoneId: w.day.id } })
  expect(await w.open()).toMatchObject({ name: 'Their day' })
  await prisma.task.update({ where: { id: w.sweep.id }, data: { archived: true, state: 'TODO' } })
  expect(await refusal(w.open())).toEqual(missing)
  await prisma.task.update({ where: { id: w.sweep.id }, data: { archived: false } })
  await prisma.projectMember.deleteMany({ where: { userId: w.baker.id } })
  expect(await refusal(w.open())).toEqual(missing)
})

it('leads to its own page for who sees its project, and from it nothing else of the milestone opens or changes @AS7 @AS8 @SC-2467', async () => {
  const w = await world()
  expect(await w.open(w.owner)).toEqual({ opensAs: `OVEN-${w.day.number}` })
  await joinProjectAs(w.ovens.id, w.outsider.id, 'VIEWER')
  expect(await w.open(w.outsider)).toEqual({ opensAs: `OVEN-${w.day.number}` })
  const me = as(w.baker)
  expect(await refusal(getMilestoneByKey({ milestoneKey: `OVEN-${w.day.number}` }, me))).toEqual([404, 'Milestone not found'])
  for (const milestoneId of [w.day.id, w.address]) {
    for (const call of [
      () => getMilestoneActivity({ milestoneId }, me), () => getMilestoneOutOfSight({ milestoneId }, me), () => updateMilestone({ milestoneId, name: 'X' }, me), () => releaseMilestone({ milestoneId }, me),
      () => deleteMilestone({ milestoneId }, me), () => takeOffMilestone({ milestoneId, taskId: w.move.id }, me),
    ]) expect(await refusal(call())).toEqual([404, 'Milestone not found'])
  }
})
