/** What the View panel's filters offer and what is chosen in them, in words (roadmap.md RD5a, RD5b): pure. */
import { TASK_STATE_LABELS } from '@agenthix/core'
import { ATTENTION, PRIORITIES, type ChosenFilters } from '../../../paths'
import type { RoadmapOptions } from '../../../roadmapFilter'

export interface Choice { value: string; name: string; /** Tells two of one name apart. */ beside?: string }
/** The filters of cards, as the panel lists them. */
export type CardFilter = 'statuses' | 'agentIds' | 'priorities' | 'attention' | 'productIds'
export interface FilterRow { key: CardFilter; label: string; choices: Choice[] }

const PRIORITY_WORDS = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' } as const
const ATTENTION_WORDS = { risk: 'At risk', blocked: 'Blocked' } as const

/** Those offered, and after them any chosen that no card has any more, so it can be taken off. */
const withChosen = (offered: Choice[], chosen: readonly string[] = [], name: (value: string) => string): Choice[] =>
  [...offered, ...chosen.filter(v => !offered.some(o => o.value === v)).map(value => ({ value, name: name(value) }))]

/** An agent is offered only where the reader sees some of the work (access.md A7): else there is none to choose, and no row. */
export function filterRows({ statuses, agents, products = [] }: Pick<RoadmapOptions, 'statuses' | 'agents'> & Partial<Pick<RoadmapOptions, 'products'>>, f: ChosenFilters): FilterRow[] {
  const twice = (name: string) => statuses.filter(s => s.name === name).length > 1
  const agentRow = withChosen(agents.map(a => ({ value: a.id, name: a.name })), f.agentIds, () => 'An agent not on this roadmap')
  // A product is offered where a card names it; choosing one takes in what is under it too.
  const productRow = withChosen(products.map(p => ({ value: p.id, name: p.name })), f.productIds, () => 'A product no card names')
  return [
    { key: 'statuses', label: 'Status', choices: withChosen(statuses.map(s => ({ value: s.id, name: s.name, ...(twice(s.name) ? { beside: TASK_STATE_LABELS[s.state] } : {}) })), f.statuses, v => v.slice(v.indexOf(':') + 1)) },
    ...(agentRow.length > 0 ? [{ key: 'agentIds' as const, label: 'Agent', choices: agentRow }] : []),
    ...(productRow.length > 0 ? [{ key: 'productIds' as const, label: 'Product', choices: productRow }] : []),
    { key: 'priorities', label: 'Priority', choices: PRIORITIES.map(value => ({ value, name: PRIORITY_WORDS[value] })) },
    { key: 'attention', label: 'Needs attention', choices: ATTENTION.map(value => ({ value, name: ATTENTION_WORDS[value] })) },
  ]
}

/** What one filter is set to, at the end of its row: "Any", "High, Medium", "3 chosen". */
export const setTo = (names: readonly string[]): string => (names.length === 0 ? 'Any' : names.length > 2 ? `${names.length} chosen` : names.join(', '))

/** The chosen ones of these, in the order they are offered. */
export const chosenOf = ({ choices }: FilterRow, values: readonly string[] = []): string[] => choices.filter(c => values.includes(c.value)).map(c => c.name)

/** "Bakery", "Bakery and Delivery vans", "Bakery, Delivery vans and 3 more". */
function listed(names: readonly string[], joins: 'and' | 'or'): string {
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} ${joins} ${names.length - 2} more`
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${joins} ${names.at(-1)}`
}

/** Each filter that is on, in words (RD5a): "Bakery and Delivery vans", "High or Medium priority". As many as the View button counts. */
export function filtersSaid(f: ChosenFilters, rows: readonly FilterRow[], from: readonly string[]): string[] {
  const said: Record<CardFilter, (names: string) => string> = { statuses: n => n, agentIds: n => `Given to ${n}`, priorities: n => `${n} priority`, attention: n => n, productIds: n => `For ${n}` }
  return [
    ...(from.length > 0 ? [listed(from, 'and')] : []), ...(f.noMilestone === false ? ['Leaves out No milestone'] : []), ...(f.operational === false ? ['Leaves out Operational'] : []),
    ...rows.flatMap((row) => { const names = chosenOf(row, f[row.key]); return names.length > 0 ? [said[row.key](listed(names, 'or'))] : [] }),
  ]
}

/** The same filters with one value of one of them ticked or not. */
export function withTicked<K extends 'from' | CardFilter>(f: ChosenFilters, key: K, value: string, on: boolean): ChosenFilters {
  const now = (f[key] ?? []) as readonly string[]
  return { ...f, [key]: on ? [...now.filter(v => v !== value), value] : now.filter(v => v !== value) }
}
