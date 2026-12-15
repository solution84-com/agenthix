/**
 * A plan across three projects, for the planning integration tests: a bakery that plans the opening, its ovens and its
 * vans. `owner` works in all three; `baker` plans the bakery alone, and nobody put them in the others.
 */
import { prisma } from '../../../test/db'
import { createProject, createUserWithRole, joinProjectAs } from '../../../test/factories'

let number = 0
/** Each made a second after the one before, so what is in the order it was made never ties. */
const madeAt = () => new Date(Date.now() - 1_000_000 + number * 1000)

export async function planWorld() {
  number = 0
  const [owner, baker, outsider] = await Promise.all(['Olive', 'Bram', 'Una'].map(displayName => createUserWithRole('MEMBER', { displayName })))
  const [bakery, ovens, vans] = [
    await createProject({ name: 'Bakery', key: 'BAKE', accessLevel: 'PRIVATE' }), await createProject({ name: 'Ovens', key: 'OVEN', accessLevel: 'PRIVATE' }),
    await createProject({ name: 'Vans', key: 'VAN', accessLevel: 'PRIVATE' }),
  ]
  for (const p of [bakery, ovens, vans]) await joinProjectAs(p.id, owner!.id, 'MEMBER')
  await joinProjectAs(bakery.id, baker!.id, 'PLANNER')
  const milestone = (projectId: string, name: string, more: Record<string, unknown> = {}) =>
    prisma.milestone.create({ data: { projectId, name, number: ++number, createdAt: madeAt(), date: new Date('2027-05-01'), ...more } })
  const task = (projectId: string, title: string, more: Record<string, unknown> = {}) =>
    prisma.task.create({ data: { projectId, title, number: ++number, createdAt: madeAt(), state: 'TODO', onBehalfOfUserId: owner!.id, ...more } as never })
  /** A task of a type of this kind, whatever the project calls it. */
  const ofKind = (kind: 'EPIC' | 'INITIATIVE' | 'CUSTOM', name: string) => async (projectId: string, title: string, more: Record<string, unknown> = {}) => {
    const type = await prisma.taskType.upsert({ where: { projectId_name: { projectId, name } }, create: { projectId, name, kind }, update: {} })
    return task(projectId, title, { typeId: type.id, ...more })
  }
  const block = (waits: { id: string }, on: { id: string }) => prisma.taskBlock.create({ data: { taskId: waits.id, blockedById: on.id, createdAt: new Date(Date.now() + ++number * 1000) } })
  return { epic: ofKind('EPIC', 'Epic'), initiative: ofKind('INITIATIVE', 'Initiative'), contract: ofKind('CUSTOM', 'Contract'), block, owner: owner!, baker: baker!, outsider: outsider!, bakery, ovens, vans, milestone, task }
}

export type PlanWorld = Awaited<ReturnType<typeof planWorld>>

export const as = (user: { id: string }) => ({ user })
/** What a refusal says, whole: two that must be one are compared by it. */
export const refusal = (p: unknown) => Promise.resolve(p).then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
export const daysFrom = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000)
