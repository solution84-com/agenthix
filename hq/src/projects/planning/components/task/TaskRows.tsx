import type { ReactNode } from 'react'
import { useState } from 'react'
import { Link } from 'react-router'
import { BoardMenu, type BoardMenuItem } from '@agenthix/ui/board'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { ColumnChip, TaskTypePill, WaitsForMark, type TaskWaitsFor } from '@agenthix/ui/tasks'
import type { PlanCard } from '../../planCards'
import { taskHref } from '../links'
import { CountBar, RiskPill } from '../marks'
import { planDay } from '../planDay'

/** Wide: a column each, whatever the row has. Narrow: the title and ⋯, then the rest on a line of their own. */
const WIDE = { plain: '@xl:grid-cols-[minmax(0,1fr)_7rem_4.5rem_5.5rem]', menus: '@xl:grid-cols-[minmax(0,1fr)_7rem_4.5rem_5.5rem_1.75rem]' }
/** On a row's ⋯: it looks the same on a phone, with 44 px to tap. */
export const TAP = 'max-sm:[&>button]:relative max-sm:[&>button]:after:absolute max-sm:[&>button]:after:-inset-2'
/** More than this are folded: the page's comments stay within reach. */
const SHOWN = 30

/** "Waits for SHOP-55", or of several "Waits for 2 here" (tasks.md T22a): the other rows it waits for, by key. */
const waitsWords = (keys: readonly string[]) => (keys.length === 1 ? `Waits for ${keys[0]}` : `Waits for ${keys.length} here`)

/** Ticking rows to act on several: those that may be, and those that are. */
export interface Ticks { may: ReadonlySet<string>; on: ReadonlySet<string>; toggle: (t: PlanCard) => void }

function Row({ task: t, waitsFor = [], people, action, menus, marked, ticks }: { task: PlanCard; waitsFor?: readonly string[]; people?: TaskWaitsFor | null; action?: BoardMenuItem; menus: boolean; marked: boolean; ticks?: Ticks }) {
  const ticked = !!ticks?.on.has(t.id)
  return (
    <li data-ticked={ticked || undefined} className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-2.5 pr-4 ${ticks ? 'pl-11' : 'pl-4'} ${menus ? WIDE.menus : WIDE.plain} ${ticked ? 'bg-selected' : marked ? 'bg-surface-hover' : ''}`}>
      {ticks?.may.has(t.id) && (
        <label className="absolute inset-y-0 left-0 flex w-11 cursor-pointer items-center justify-center">
          <input type="checkbox" aria-label={`Select ${t.title}`} className="size-4 accent-accent" checked={ticked} onChange={() => ticks.toggle(t)} />
        </label>
      )}
      <span className="min-w-0">
        <Link to={taskHref(t.key)} title={t.title} className={`block truncate rounded text-body hover:underline ${t.state === 'DONE' ? 'text-text-secondary' : 'text-text-primary'} ${FOCUS_RING}`}>{t.title}</Link>
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-micro text-text-muted">
          <TaskTypePill name={t.type.name} kind={t.type.kind} /><span className="shrink-0">{t.key}</span><span className="min-w-0 truncate" title={t.project.name}>· {t.project.name}</span>
          {t.atRisk && <RiskPill why={t.atRisk} />}
          <WaitsForMark waitsFor={people} />
          {waitsFor.length > 0 && <span title={waitsFor.join(', ')} className="shrink-0 rounded-full bg-chip px-2 py-0.5 text-text-secondary">{waitsWords(waitsFor)}</span>}
        </span>
      </span>
      <span className="col-span-full row-start-2 flex items-center gap-3 @xl:contents">
        <span className="flex w-24 min-w-0 @xl:w-auto"><ColumnChip name={t.status} /></span>
        <span className="w-20 empty:hidden @xl:w-auto @xl:empty:block">{t.progress && <CountBar done={t.progress.done} total={t.progress.total} />}</span>
        <span className="ml-auto whitespace-nowrap text-right text-small text-text-secondary">{t.due && planDay(t.due)}</span>
      </span>
      {menus && <span className="col-start-2 row-start-1 @xl:col-start-5">{action && <BoardMenu heading={t.key} label={`${t.key}: more`} items={[action]} className={TAP} />}</span>}
    </li>
  )
}

interface Lines {
  title: string
  /** `waitsFor`: the keys of the others here that it waits for. */
  tasks: readonly (PlanCard & { waitsFor?: readonly string[]; waitsForPeople?: TaskWaitsFor | null })[]
  /** A row's ⋯: what this reader may do with it. */
  actionOf?: (t: PlanCard) => BoardMenuItem | undefined
  /** The id of one just added. */
  marked?: string
  ticks?: Ticks
  /** None of them folded, however many. */
  whole?: boolean
}

/** The rows themselves, the first of a long list and then all of it. */
export function TaskLines({ title, tasks, actionOf, marked, ticks, whole = false }: Lines) {
  const [all, setAll] = useState(whole)
  const folded = !all && tasks.length > SHOWN + 1
  const shown = folded ? tasks.filter((t, n) => n < SHOWN || t.id === marked) : tasks
  const actions = new Map(tasks.map(t => [t.id, actionOf?.(t)]))
  const menus = [...actions.values()].some(Boolean)
  return (
    <>
      {tasks.length > 0 && (
        <ul aria-label={title} className="divide-y divide-border-subtle border-t border-border-subtle">
          {shown.map(t => <Row key={t.id} task={t} waitsFor={t.waitsFor} people={t.waitsForPeople} action={actions.get(t.id)} menus={menus} marked={t.id === marked} ticks={ticks} />)}
        </ul>
      )}
      {folded && (
        <p className="border-t border-border-subtle px-4 py-2.5">
          <button type="button" onClick={() => setAll(true)} className={`rounded text-small font-medium text-text-secondary hover:text-text-primary max-sm:min-h-11 ${FOCUS_RING}`}>Show all {tasks.length}</button>
        </p>
      )}
    </>
  )
}

/** The card they stand in, in a page's body; its last row is adding to it. */
export const TASKS_CARD = '@container rounded-xl border border-border bg-card'
export const TasksFoot = ({ children }: { children: ReactNode }) => <footer className="border-t border-border-subtle px-4 py-2.5">{children}</footer>

/** Tasks listed in a card in a page's body, one level, each opening its own page: a task's subtasks (tasks.md T7). */
export function TaskRows({ children, ...lines }: Lines & { /** The card's last row: adding to it. */ children?: ReactNode }) {
  return (
    <section aria-label={lines.title} className={TASKS_CARD}>
      <h2 className="px-4 py-2.5 text-body font-medium text-text-primary">{lines.title}</h2>
      <TaskLines {...lines} />
      {children && <TasksFoot>{children}</TasksFoot>}
    </section>
  )
}
