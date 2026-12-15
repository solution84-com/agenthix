import type { ReactNode } from 'react'
import { useState } from 'react'
import { Link } from 'react-router'
import { BoardMenu, type BoardMenuItem } from '@agenthix/ui/board'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { ColumnChip, TaskTypePill } from '@agenthix/ui/tasks'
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

function Row({ task: t, action, menus, marked }: { task: PlanCard; action?: BoardMenuItem; menus: boolean; marked: boolean }) {
  return (
    <li className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 ${menus ? WIDE.menus : WIDE.plain} ${marked ? 'bg-surface-hover' : ''}`}>
      <span className="min-w-0">
        <Link to={taskHref(t.key)} title={t.title} className={`block truncate rounded text-body hover:underline ${t.state === 'DONE' ? 'text-text-secondary' : 'text-text-primary'} ${FOCUS_RING}`}>{t.title}</Link>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-micro text-text-muted">
          <TaskTypePill name={t.type.name} kind={t.type.kind} /><span className="shrink-0">{t.key}</span><span className="min-w-0 truncate" title={t.project.name}>· {t.project.name}</span>
          {t.atRisk && <RiskPill why={t.atRisk} />}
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

/** Tasks listed in a card in a page's body, one level, each opening its own page: a task's subtasks (tasks.md T7). */
export function TaskRows({ title, tasks, actionOf, marked, children }: {
  title: string
  tasks: readonly PlanCard[]
  /** A row's ⋯: what this reader may do with it. */
  actionOf?: (t: PlanCard) => BoardMenuItem | undefined
  /** The id of one just added. */
  marked?: string
  /** The card's last row: adding to it. */
  children?: ReactNode
}) {
  const [all, setAll] = useState(false)
  const folded = !all && tasks.length > SHOWN + 1
  const shown = folded ? tasks.filter((t, n) => n < SHOWN || t.id === marked) : tasks
  const actions = new Map(tasks.map(t => [t.id, actionOf?.(t)]))
  const menus = [...actions.values()].some(Boolean)
  return (
    <section aria-label={title} className="@container rounded-xl border border-border bg-card">
      <h2 className="px-4 py-2.5 text-body font-medium text-text-primary">{title}</h2>
      {tasks.length > 0 && (
        <ul aria-label={title} className="divide-y divide-border-subtle border-t border-border-subtle">
          {shown.map(t => <Row key={t.id} task={t} action={actions.get(t.id)} menus={menus} marked={t.id === marked} />)}
        </ul>
      )}
      {folded && (
        <p className="border-t border-border-subtle px-4 py-2.5">
          <button type="button" onClick={() => setAll(true)} className={`rounded text-small font-medium text-text-secondary hover:text-text-primary max-sm:min-h-11 ${FOCUS_RING}`}>Show all {tasks.length}</button>
        </p>
      )}
      {children && <footer className="border-t border-border-subtle px-4 py-2.5">{children}</footer>}
    </section>
  )
}
