/**
 * What a roadmap is narrowed to (roadmap.md RD5b, RD5c), read from the browser and checked field by field. `from`,
 * `noMilestone` and `operational` choose what is looked at (`roadmapFrom.ts`); the rest choose cards: any value of one, and all of them that are
 * in use. None of them changes a total, and none can tell the reader what the card itself wouldn't: an agent is asked of only
 * where they see the work, and a blocker they can't see counts the same whatever became of it.
 */
import { HttpError } from 'wasp/server'
import { TASK_STATES, type AgentRef, type TaskState } from '@agenthix/core'
import { idOf, oneOf, statusArg, statusOf } from '../taskList/taskListArgs'
import { ATTENTION, CHOSEN_MAX, PRIORITIES, type Attention, type Priority } from './paths'
import type { CardRead, ProductRef } from './planCards'
import { allProductNodes } from '../../products/projectProducts'
import { underAny } from '../../products/productTree'
import type { Sees } from './progress'

export type RoadmapFilter = {
  /** Whose milestones: projects by key, `space:<key>` for all of a space's, `yours` for Your space's, `unseen` for those of projects the reader can't see. None, every one. */
  from?: string[]
  /** False leaves No milestone out. */
  noMilestone?: boolean
  /** False leaves operational work out. */
  operational?: boolean
  /** Statuses by name, each with the state it is under, as Tasks' filter names one. */
  statuses?: string[]
  agentIds?: string[]
  priorities?: Priority[]
  /** At risk, or waiting for something: either. */
  attention?: Attention[]
  /** Products by id: a card that names any of them or a product under one. */
  productIds?: string[]
  /** Tasks and milestones the reader has just made here, by id: shown though the rest would hide them (RD7b). It adds nothing they can't see. */
  keep?: string[]
}

const KEPT_MAX = 100, FROM_WORD_MAX = 64

/** A list of what `read` takes, or nothing where none is given. */
function listOf<T>(value: unknown, name: string, read: (one: unknown) => T | undefined, max = CHOSEN_MAX): T[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > max) throw new HttpError(400, `${name} is a list of at most ${max}`)
  return value.map((one) => {
    const said = read(one)
    if (said === undefined) throw new HttpError(400, `${name} has an empty value in it`)
    return said
  })
}

function fromOf(one: unknown): string {
  if (typeof one !== 'string' || one.length > FROM_WORD_MAX) throw new HttpError(400, 'from is a list of projects and spaces by their keys')
  return one
}

export function parseRoadmapFilter(raw: unknown): RoadmapFilter {
  const a = (raw ?? {}) as Record<string, unknown>
  if (a.noMilestone !== undefined && a.noMilestone !== null && typeof a.noMilestone !== 'boolean') throw new HttpError(400, 'noMilestone must be true or false')
  if (a.operational !== undefined && a.operational !== null && typeof a.operational !== 'boolean') throw new HttpError(400, 'operational must be true or false')
  return {
    from: listOf(a.from, 'from', fromOf), noMilestone: a.noMilestone !== false, operational: a.operational !== false, statuses: listOf(a.statuses, 'statuses', statusArg),
    agentIds: listOf(a.agentIds, 'agentIds', one => idOf(one, 'agentIds')), priorities: listOf(a.priorities, 'priorities', one => oneOf(one, PRIORITIES, 'priorities')),
    attention: listOf(a.attention, 'attention', one => oneOf(one, ATTENTION, 'attention')),
    productIds: listOf(a.productIds, 'productIds', one => idOf(one, 'productIds')), keep: listOf(a.keep, 'keep', one => idOf(one, 'keep'), KEPT_MAX),
  }
}

const inUse = <T>(chosen: readonly T[] | undefined): chosen is readonly T[] => !!chosen && chosen.length > 0

export const choosesCards = (f: RoadmapFilter): boolean => [f.statuses, f.agentIds, f.priorities, f.attention, f.productIds].some(inUse)

/**
 * `works`: the projects whose work the reader sees. `blocked`: the cards that wait for something, by id. `products`: the
 * products chosen and every one under them (`productsChosen`).
 */
export function shows(f: RoadmapFilter, { card, agent, priority }: CardRead, works: Sees, blocked: ReadonlySet<string>, products: ReadonlySet<string> = new Set()): boolean {
  const needs: Record<Attention, () => boolean> = { risk: () => card.atRisk !== null, blocked: () => blocked.has(card.id) }
  return (!inUse(f.statuses) || f.statuses.includes(statusOf(card.state, card.status)))
    && (!inUse(f.agentIds) || (agent !== null && works.has(card.project.id) && f.agentIds.includes(agent.id)))
    && (!inUse(f.priorities) || f.priorities.includes(priority)) && (!inUse(f.attention) || f.attention.some(a => needs[a]()))
    && (!inUse(f.productIds) || card.products.some(p => products.has(p.id)))
}

/** The products a filter chooses and every product under them; empty where it chooses none. */
export async function productsChosen(f: RoadmapFilter): Promise<ReadonlySet<string>> {
  return inUse(f.productIds) ? underAny(await allProductNodes(), f.productIds) : new Set()
}

/** What each filter offers: the values of the cards there before any filter. */
export type RoadmapOptions = {
  statuses: { id: string; name: string; state: TaskState }[]
  /** Those of cards whose work the reader sees. */
  agents: { id: string; name: string }[]
  /** The products the cards name, as their trees draw them. */
  products: ProductRef[]
}

export function optionsOf(reads: Iterable<CardRead>, works: Sees, order: readonly string[] = []): RoadmapOptions {
  const all = [...reads]
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const statuses = new Map(all.map(({ card: c }) => [statusOf(c.state, c.status), { name: c.status, state: c.state }]))
  const agents = new Map(all.flatMap(({ card, agent }): [string, AgentRef][] => (agent && works.has(card.project.id) ? [[agent.id, agent]] : [])))
  const products = new Map(all.flatMap(({ card }) => card.products.map(p => [p.id, p] as const)))
  const place = (id: string) => { const at = order.indexOf(id); return at === -1 ? Number.MAX_SAFE_INTEGER : at }
  return {
    statuses: TASK_STATES.flatMap(state => [...statuses].filter(([, s]) => s.state === state).map(([id, s]) => ({ id, ...s })).sort(byName)),
    agents: [...agents.values()].map(({ id, name }) => ({ id, name })).sort(byName),
    products: [...products.values()].sort((a, b) => place(a.id) - place(b.id) || byName(a, b)),
  }
}
