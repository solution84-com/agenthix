import { Link } from 'react-router'
import { Button, FilterSelect, FOCUS_RING, SearchField, SegmentedControl } from '@agenthix/ui/primitives'
import { TaskStatusPill, TaskTypePill } from '@agenthix/ui/tasks'
import type { OperationalList as List, OperationalTab } from '../../operationalRead'
import type { OperationalTask } from '../../operationalLane'
import type { Priority } from '../../paths'
import { ageWords, OPERATIONAL_MEANS, OPERATIONAL_WORK } from '../../roadmapWords'
import { taskHref } from '../links'
import { CountBar, RiskPill } from '../marks'
import { TASKS_CARD, TasksFoot } from '../task/TaskRows'

/** What the list is searched and narrowed by. */
export interface OperationalAsked { text: string; status?: string; agentId?: string; priority?: Priority }

const PRIORITIES: { value: Priority; name: string }[] = [{ value: 'HIGH', name: 'High' }, { value: 'MEDIUM', name: 'Medium' }, { value: 'LOW', name: 'Low' }]
/** The month a day is in where the reader is, as hq names one. */
const monthOf = (at: Date | string) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthWords = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const dayWords = (at: Date | string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function Row({ task: t, when }: { task: OperationalTask; when: string }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 @xl:grid-cols-[minmax(0,1fr)_7rem_4.5rem_5.5rem]">
      <span className="col-span-full min-w-0 @xl:col-span-1">
        <Link to={taskHref(t.key)} title={t.title} className={`block truncate rounded text-body hover:underline ${t.state === 'DONE' ? 'text-text-secondary' : 'text-text-primary'} ${FOCUS_RING}`}>{t.title}</Link>
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-micro text-text-muted">
          <TaskTypePill name={t.type.name} kind={t.type.kind} /><span className="shrink-0">{t.key}</span><span className="min-w-0 truncate" title={t.project.name}>· {t.project.name}</span>
          {t.atRisk && <RiskPill why={t.atRisk} />}
        </span>
      </span>
      <span className="flex min-w-0 items-center gap-3 @xl:contents">
        <span className="flex min-w-0"><TaskStatusPill name={t.status} state={t.state} /></span>
        <span className="w-20 empty:hidden @xl:w-auto @xl:empty:block">{t.progress && <CountBar done={t.progress.done} total={t.progress.total} />}</span>
      </span>
      <span className="whitespace-nowrap text-right text-small tabular-nums text-text-secondary">{when}</span>
    </li>
  )
}

const ROWS = 'divide-y divide-border-subtle border-t border-border-subtle first:border-t-0'

/** Everything operational: what is open, or what is done under the month it was finished in, archived since or not. */
export function OperationalList({ list, tab, onTab, asked, onAsk, onMore }: {
  list: List
  tab: OperationalTab
  onTab: (tab: OperationalTab) => void
  asked: OperationalAsked
  onAsk: (next: OperationalAsked) => void
  onMore: () => void
}) {
  const { tasks, counts, options } = list, now = new Date()
  const narrowed = !!(asked.text.trim() || asked.status || asked.agentId || asked.priority)
  const months = list.months.map(m => ({ ...m, tasks: tasks.filter(t => t.doneAt && monthOf(t.doneAt) === m.month) })).filter(m => m.tasks.length > 0)
  return (
    <div className="space-y-4 px-6 pt-6 max-lg:px-3">
      <div>
        <h1 className="text-h2 font-medium text-text-primary">{OPERATIONAL_WORK}</h1>
        <p className="mt-1 text-small text-text-secondary">{OPERATIONAL_MEANS}. It counts toward no milestone.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl<OperationalTab>
          kind="tabs" label="Open or done" value={tab} onChange={onTab}
          options={[{ value: 'open', label: `Open ${counts.open}` }, { value: 'done', label: `Done ${counts.done}` }]}
        />
        <SearchField label="Search by title or number" value={asked.text} onChange={text => onAsk({ ...asked, text })} className="w-64 max-sm:w-full" />
        <FilterSelect label="Status" value={asked.status ?? ''} onChange={v => onAsk({ ...asked, status: v || undefined })}>
          <option value="">Any status</option>{options.statuses.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </FilterSelect>
        {options.agents.length > 0 && (
          <FilterSelect label="Agent" value={asked.agentId ?? ''} onChange={v => onAsk({ ...asked, agentId: v || undefined })}>
            <option value="">Any agent</option>{options.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </FilterSelect>
        )}
        <FilterSelect label="Priority" value={asked.priority ?? ''} onChange={v => onAsk({ ...asked, priority: PRIORITIES.find(p => p.value === v)?.value })}>
          <option value="">Any priority</option>{PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.name}</option>)}
        </FilterSelect>
      </div>
      {tasks.length === 0 ? (
        <p role="status" className="text-body text-text-muted">{narrowed ? 'Nothing matches.' : tab === 'done' ? 'Nothing operational is done yet.' : 'Nothing operational is open.'}</p>
      ) : (
        <section aria-label={tab === 'done' ? 'Done' : 'Open'} className={TASKS_CARD}>
          {tab === 'open' ? <ul aria-label="Open" className={ROWS}>{tasks.map(t => <Row key={t.id} task={t} when={ageWords(t.since, now)} />)}</ul>
            : months.map(m => (
              <div key={m.month} className="border-t border-border-subtle first:border-t-0">
                <h2 className="px-4 pb-1.5 pt-3 text-small font-medium text-text-secondary">{monthWords(m.month)} · {m.count} done</h2>
                <ul aria-label={monthWords(m.month)} className={ROWS}>{m.tasks.map(t => <Row key={t.id} task={t} when={dayWords(t.doneAt!)} />)}</ul>
              </div>
            ))}
          {list.left > 0 && <TasksFoot><Button variant="secondary" size="sm" onClick={onMore}>Show more, {list.left} left</Button></TasksFoot>}
        </section>
      )}
    </div>
  )
}
