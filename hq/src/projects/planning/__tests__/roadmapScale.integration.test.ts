/** The roadmap of 2,000 tasks over 20 projects is read in as many queries as a small one. */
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
import { as } from './planWorld'

const letter = (n: number) => String.fromCharCode(65 + n)
let key = 0

/** Each project has two milestones, one released, and tasks three deep; every third hangs under one of the project before. */
async function plan(projects: number, tasksEach: number) {
  const person = await createUserWithRole('MEMBER')
  const rows: Record<string, unknown>[] = [], blocks: { taskId: string; blockedById: string }[] = []
  const milestones: Record<string, unknown>[] = []
  const id = (p: number, t: number) => `${person.id}-${p}-${t}`
  let first = { id: '', key: '' }
  for (let p = 0; p < projects; p++) {
    const project = await createProject({ key: `S${letter(key % 26)}${letter(Math.floor(key++ / 26))}`, accessLevel: 'PRIVATE' })
    if (p === 0) first = project
    await joinProjectAs(project.id, person.id)
    for (const released of [false, true]) {
      milestones.push({ id: `${person.id}-m${p}-${released}`, projectId: project.id, number: 10_000 + Number(released), name: `M${p}`, date: new Date('2027-05-01'), releasedAt: released ? new Date() : null })
    }
    for (let t = 0; t < tasksEach; t++) {
      const top = t < tasksEach / 10
      rows.push({
        id: id(p, t), projectId: project.id, number: t + 1, title: `Task ${t}`, onBehalfOfUserId: person.id, state: t % 4 === 0 ? 'DONE' : 'TODO', planFinish: new Date(t % 7 === 0 ? '2027-05-09' : '2027-04-09'),
        ...(top ? { milestoneId: `${person.id}-m${p}-${t % 5 === 4}` } : { parentId: id(p > 0 && t % 3 === 0 ? p - 1 : p, Math.floor(t / 10)) }),
      })
      if (t > 0 && top) blocks.push({ taskId: id(p, t), blockedById: id(p, t - 1) })
    }
  }
  await prisma.milestone.createMany({ data: milestones as never })
  await prisma.task.createMany({ data: rows.filter(r => r.milestoneId) as never })
  await prisma.task.createMany({ data: rows.filter(r => !r.milestoneId) as never })
  await prisma.taskBlock.createMany({ data: blocks })
  return { person, task: id(0, 0), project: first.id, milestoneKey: `${first.key}-10000` }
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

it('takes the same number of queries for 2,000 tasks over 20 projects as for 40 over 2 @SC-2433', async () => {
  const reads = (w: Awaited<ReturnType<typeof plan>>) => ({
    cards: () => getRoadmap(undefined, as(w.person)), flow: () => getRoadmap({ flow: true }, as(w.person)), released: () => getReleasedMilestones({}, as(w.person)),
    milestone: () => getMilestoneByKey({ milestoneKey: w.milestoneKey }, as(w.person)), subtasks: () => getSubtasks({ taskId: w.task }, as(w.person)), overview: () => getProjectOverview({ projectId: w.project }, as(w.person)),
  })
  const small = reads(await plan(2, 20)), busy = await plan(20, 100), large = reads(busy)
  const said: string[] = []
  for (const name of Object.keys(small) as (keyof typeof small)[]) {
    const few = await measured<unknown>(small[name]), many = await measured<unknown>(large[name])
    expect(few.queries, name).toBeGreaterThan(3)
    expect(many.queries, name).toBe(few.queries)
    said.push(`${name}: ${many.queries} queries, ${many.ms} ms`)
  }
  const sections = [(await large.cards()).sections, (await large.released()).sections, (await getReleasedMilestones({ skip: 10 }, as(busy.person))).sections].flat()
  expect([sections.length, sections.reduce((n, section) => n + section.progress.total, 0)]).toEqual([40, 2000])
  console.info(said.join('\n'))
}, 120_000)
