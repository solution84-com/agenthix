/** The roadmap of 3,000 tasks over 20 projects, a third of them due for nothing, is read in as many queries as a small one. */
import { expect, it, vi } from 'vitest'

const sql = vi.hoisted(() => ({ count: 0 }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  // The database's own address is settled by the shared test client, so it is loaded first.
  await import('../../../test/db')
  const { PrismaClient } = await import('@prisma/client')
  const { withoutPrismaEnvFile } = await import('../../../test/prismaEnvFile')
  const client = withoutPrismaEnvFile(() => new PrismaClient({ log: [{ emit: 'event', level: 'query' }] }))
  client.$on('query', () => { sql.count++ })
  return { ...actual, prisma: client }
})

import { prisma } from '../../../test/db'
import { createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'
import { getReleasedMilestones, getRoadmap } from '../roadmapRead'
import { getMilestoneByKey } from '../milestoneReads'
import { getProjectOverview } from '../overviewRead'
import { getSubtasks } from '../subtasks'
import { getTimelineRows } from '../timelineRows'
import { as } from './planWorld'

const letter = (n: number) => String.fromCharCode(65 + n)
let key = 0

/**
 * Each project has two milestones, one released, and tasks three deep, the top ones epics; every third hangs under one of
 * the project before. `loose`: as many more in each with no milestone, the first two epics with one task each, the rest in nothing.
 */
async function plan(projects: number, tasksEach: number, loose: number) {
  const person = await createUserWithRole('MEMBER')
  const rows: Record<string, unknown>[] = [], blocks: { taskId: string; blockedById: string }[] = []
  const milestones: Record<string, unknown>[] = []
  const id = (p: number, t: number) => `${person.id}-${p}-${t}`
  let first = { id: '', key: '' }
  const keys: string[] = []
  for (let p = 0; p < projects; p++) {
    const project = await createProject({ key: `S${letter(key % 26)}${letter(Math.floor(key++ / 26))}`, accessLevel: 'PRIVATE' })
    if (p === 0) first = project
    keys.push(project.key)
    const { id: typeId } = await prisma.taskType.create({ data: { projectId: project.id, name: 'Epic', kind: 'EPIC' } })
    await joinProjectAs(project.id, person.id)
    for (const released of [false, true]) {
      milestones.push({ id: `${person.id}-m${p}-${released}`, projectId: project.id, number: 10_000 + Number(released), name: `M${p}`, date: new Date('2027-05-01'), releasedAt: released ? new Date() : null })
    }
    for (let t = 0; t < tasksEach; t++) {
      const top = t < tasksEach / 10
      rows.push({
        id: id(p, t), projectId: project.id, number: t + 1, title: `Task ${t}`, onBehalfOfUserId: person.id, state: t % 4 === 0 ? 'DONE' : 'TODO', planFinish: new Date(t % 7 === 0 ? '2027-05-09' : '2027-04-09'),
        ...(top ? { typeId, milestoneId: `${person.id}-m${p}-${t % 5 === 4}` } : { parentId: id(p > 0 && t % 3 === 0 ? p - 1 : p, Math.floor(t / 10)) }),
      })
      if (t > 0 && top) blocks.push({ taskId: id(p, t), blockedById: id(p, t - 1) })
    }
    for (let t = 0; t < loose; t++) {
      const mine = tasksEach + t
      rows.push({
        id: id(p, mine), projectId: project.id, number: mine + 1, title: `Loose ${t}`, onBehalfOfUserId: person.id, state: 'TODO',
        ...(t < 2 ? { typeId } : {}), ...(t === 2 || t === 3 ? { parentId: id(p, mine - 2) } : {}),
      })
    }
    // The second on another part of the roadmap, so that Flow has something from elsewhere to read in a small plan too.
    if (loose > 1) blocks.push({ taskId: id(p, tasksEach + 1), blockedById: id(p, tasksEach) }, { taskId: id(p, 0), blockedById: id(p, tasksEach) })
  }
  await prisma.milestone.createMany({ data: milestones as never })
  await prisma.task.createMany({ data: rows.filter(r => !r.parentId) as never })
  await prisma.task.createMany({ data: rows.filter(r => r.parentId) as never })
  await prisma.taskBlock.createMany({ data: blocks })
  return { person, keys, task: id(0, 0), project: first.id, milestoneKey: `${first.key}-10000` }
}

async function measured<T>(read: () => Promise<T>): Promise<{ queries: number; ms: number; answer: T }> {
  // Once before, for the connection.
  await read()
  // Its events arrive a moment after each answer.
  const settled = () => new Promise(resolve => setTimeout(resolve, 100))
  await settled()
  sql.count = 0
  const start = performance.now()
  const answer = await read()
  const ms = Math.round(performance.now() - start)
  await settled()
  return { queries: sql.count, ms, answer }
}

it('takes the same number of queries for 3,000 tasks over 20 projects, 1,000 of them with no milestone, as for 108 over 2 @SC-2433', async () => {
  const reads = (w: Awaited<ReturnType<typeof plan>>) => ({
    cards: () => getRoadmap(undefined, as(w.person)), flow: () => getRoadmap({ flow: true }, as(w.person)), byDate: () => getRoadmap({ groupBy: 'date' }, as(w.person)),
    blocked: () => getRoadmap({ attention: ['risk', 'blocked'] }, as(w.person)), one: () => getRoadmap({ projectId: w.project }, as(w.person)), dates: () => getRoadmap({ dates: true }, as(w.person)), datesByDate: () => getRoadmap({ dates: true, groupBy: 'date' }, as(w.person)), datesOfOne: () => getRoadmap({ dates: true, projectId: w.project }, as(w.person)),
    under: () => getTimelineRows({ taskId: w.task }, as(w.person)), underNone: () => getTimelineRows({ none: true }, as(w.person)), noMilestone: () => getRoadmap({ from: w.keys }, as(w.person)), released: () => getReleasedMilestones({}, as(w.person)),
    milestone: () => getMilestoneByKey({ milestoneKey: w.milestoneKey }, as(w.person)), subtasks: () => getSubtasks({ taskId: w.task }, as(w.person)), overview: () => getProjectOverview({ projectId: w.project }, as(w.person)),
  })
  const small = reads(await plan(2, 50, 4)), busy = await plan(20, 100, 50), large = reads(busy)
  const said: string[] = []
  for (const name of Object.keys(small) as (keyof typeof small)[]) {
    const few = await measured<unknown>(small[name]), many = await measured<unknown>(large[name])
    expect(few.queries, name).toBeGreaterThan(3)
    expect(many.queries, name).toBe(few.queries)
    said.push(`${name}: ${many.queries} queries, ${many.ms} ms`)
  }
  const { groups } = await large.cards()
  expect(groups.map(g => g.none?.cards.length)).toEqual(Array.from({ length: 20 }, () => 2))
  const sections = [groups.flatMap(g => g.sections), (await large.released()).sections, (await getReleasedMilestones({ skip: 10 }, as(busy.person))).sections].flat()
  expect([sections.length, sections.reduce((n, section) => n + section.total.total, 0)]).toEqual([40, 2000])
  console.info(said.join('\n'))
}, 120_000)
