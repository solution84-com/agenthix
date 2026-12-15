import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useLocation } from 'react-router'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import type { BoardMenuItem } from '@agenthix/ui/board'
import type { InMilestone } from '../../milestoneReads'
import type { PlanCard } from '../../planCards'
import type { MilestoneTotal } from '../../progress'
import { UNGROUPED, ungroupedWords } from '../../roadmapWords'
import { UNGROUPED_AT } from '../links'
import { TaskLines, TASKS_CARD, TasksFoot, type Ticks } from '../task/TaskRows'

const CARDS = 'Epics and initiatives'

/** One of the two lists, folding under its heading. */
function List({ title, said, open, onToggle, heading, children }: { title: string; said: string; open: boolean; onToggle: () => void; heading?: RefObject<HTMLHeadingElement | null>; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-border-subtle first:border-t-0 [&:first-child>header]:rounded-t-xl">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 bg-surface-2 px-4 py-2.5">
        <h2 ref={heading} tabIndex={heading ? -1 : undefined} className={`scroll-mt-4 rounded text-body font-medium text-text-primary ${FOCUS_RING}`}>
          <button type="button" aria-expanded={open} onClick={onToggle} className={`-ml-0.5 flex items-center gap-1.5 rounded max-sm:min-h-11 ${FOCUS_RING}`}>
            {open ? <ChevronDown size={16} aria-hidden className="text-text-muted" /> : <ChevronRight size={16} aria-hidden className="text-text-muted" />}{title}
          </button>
        </h2>
        <span className="text-small tabular-nums text-text-secondary">{said}</span>
      </header>
      {open && children}
    </section>
  )
}

/**
 * What is in a milestone, in two lists (roadmap.md RD10c): its epics and initiatives, then its tasks in none, where those that
 * may be are ticked and grouped (RD10d). At `#ungrouped` the page opens at the second, with the keyboard there.
 */
export function MilestoneTasks({ tasks, ungroupedTasks, actionOf, marked, ticks, bar, children }: {
  tasks: InMilestone<PlanCard>
  /** All of them the person sees, those under another of them too. */
  ungroupedTasks: MilestoneTotal
  actionOf?: (t: PlanCard) => BoardMenuItem | undefined
  /** The id of one just added. */
  marked?: string
  ticks?: Ticks
  /** What can be done with those ticked. */
  bar?: ReactNode
  /** The last row, of the two together: adding to the milestone. */
  children?: ReactNode
}) {
  const { hash, key: visit } = useLocation()
  const [folded, setFolded] = useState({ cards: false, ungrouped: false })
  const heading = useRef<HTMLHeadingElement>(null)
  const toggle = (which: keyof typeof folded) => () => setFolded(now => ({ ...now, [which]: !now[which] }))
  // Once for each time the page is come to, so a read that follows never moves the person.
  useEffect(() => {
    if (hash !== UNGROUPED_AT || !heading.current) return
    setFolded(now => ({ ...now, ungrouped: false }))
    heading.current.focus({ preventScroll: true })
    heading.current.scrollIntoView?.({ block: 'start' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only coming to the page moves them
  }, [visit])
  // What was just added is in sight, whichever list its type put it in.
  const added = marked === undefined ? undefined : (['cards', 'ungrouped'] as const).find(which => tasks[which].some(t => t.id === marked))
  useEffect(() => { if (added) setFolded(now => ({ ...now, [added]: false })) }, [marked, added])
  const { cards, ungrouped } = tasks
  const done = cards.filter(t => t.state === 'DONE').length
  return (
    <section aria-label="Tasks" className={TASKS_CARD}>
      {cards.length + ungrouped.length === 0 && <h2 className="px-4 py-2.5 text-body font-medium text-text-primary">Tasks</h2>}
      {cards.length > 0 && (
        <List title={CARDS} said={`${cards.length} · ${done} done`} open={!folded.cards} onToggle={toggle('cards')}>
          <TaskLines title={CARDS} tasks={cards} actionOf={actionOf} marked={marked} />
        </List>
      )}
      {ungrouped.length > 0 && (
        <List title={UNGROUPED} said={`${ungroupedWords(ungroupedTasks.total)} · ${ungroupedTasks.done} done`} open={!folded.ungrouped} onToggle={toggle('ungrouped')} heading={heading}>
          {bar}
          <TaskLines title={UNGROUPED} tasks={ungrouped} actionOf={actionOf} marked={marked} ticks={ticks} />
        </List>
      )}
      {children && <TasksFoot>{children}</TasksFoot>}
    </section>
  )
}
