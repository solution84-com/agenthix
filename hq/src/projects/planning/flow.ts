/**
 * What each card of a milestone waits on, for the flow (roadmap.md RD8): another card there, by itself or by something
 * beneath it; a task elsewhere the reader sees; or a number of those they can't (access.md A14).
 */
import { prisma } from 'wasp/server'
import type { TaskState } from '@agenthix/core'
import { readPlanAbove } from './planRead'
import type { Reader } from './planCards'
import { isPlanned, milestoneOf, upward, type Plan, type PlanTask } from './progress'

export type WaitsOn = {
  /** Cards of the same milestone, by id. */
  cards: string[]
  elsewhere: { id: string; key: string; title: string; state: TaskState; /** Its milestone's name. */ milestone: string | null }[]
  /** How many are in projects the reader can't see. */
  unseen: number
}

/** `sections`: each milestone's cards. A task is a card of one milestone at most, so an answer is by card alone. */
export async function waitsOn(plan: Plan, sections: readonly (readonly PlanTask[])[], reader: Reader): Promise<Map<string, WaitsOn>> {
  const blocks = await prisma.taskBlock.findMany({
    where: { taskId: { in: sections.flat().map(t => t.id) } }, orderBy: [{ createdAt: 'asc' }, { blockedById: 'asc' }],
    select: { taskId: true, blockedBy: { select: { id: true, number: true, title: true, state: true, archived: true, projectId: true } } },
  })
  const planned = blocks.filter(b => isPlanned(b.blockedBy))
  const elsewhere = await readPlanAbove(planned.map(b => b.blockedBy.id))
  const byTask = new Map<string, typeof planned>()
  for (const b of planned) byTask.set(b.taskId, [...(byTask.get(b.taskId) ?? []), b])
  const out = new Map<string, WaitsOn>()
  for (const cards of sections) {
    const here = new Set(cards.map(t => t.id))
    for (const { id } of cards) {
      const waits: WaitsOn = { cards: [], elsewhere: [], unseen: 0 }
      for (const { blockedBy: b } of byTask.get(id) ?? []) {
        const project = reader.projects.get(b.projectId)
        if (!project) {
          waits.unseen++
          continue
        }
        const card = upward(plan, b.id).find(t => here.has(t.id))?.id
        // Something beneath the card itself is the card's own business.
        if (card === id || (card && waits.cards.includes(card))) continue
        if (card) waits.cards.push(card)
        else waits.elsewhere.push({ id: b.id, key: `${project.key}-${b.number}`, title: b.title, state: b.state, milestone: milestoneOf(elsewhere, b.id)?.milestone.name ?? null })
      }
      out.set(id, waits)
    }
  }
  return out
}
