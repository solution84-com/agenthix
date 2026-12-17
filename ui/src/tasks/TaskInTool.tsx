import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { TasksViewHeader } from './TasksToolParts'
import { FOCUS_RING } from '../primitives/controlStyles'

export interface TaskInToolProps {
  /** Absent on a task's own page, whose way back is the screen bar's breadcrumb. */
  onBack?: () => void
  backLabel?: string
  /** The header's title: a task's page has no "‹ Tasks" to carry its key. */
  headerTitle?: string
  /** Kept in view: the key, state, column and agent; Talk about this task, the one button for the state, ⋯. */
  header?: ReactNode
  /** What can be done with it, at the Details' top and kept in view as the page scrolls, for a page with no header. Below
      `lg` the top bar's ⋯ holds them. */
  actions?: ReactNode
  title: ReactNode
  description: ReactNode
  /** One block for the state the task is in; an epic's progress. */
  now: ReactNode
  /** Comments, Runs and Activity; an epic's Tasks first. */
  tabs: ReactNode
  /** Who, Where, When and About. */
  details: ReactNode
  /** The folded Details' one line on a narrow screen: "Writer · High · 6 Apr". */
  detailsSummary?: string
  /** In that line before the words: what must be seen without opening it. */
  detailsMark?: ReactNode
  /** At the Details' top, and on a narrow screen above their folded line, so it is read without opening them: what the
      person may not change here, and why. */
  detailsNote?: ReactNode
}

/**
 * A task's page (T0), in five parts always in the same places: the header, kept in view; the title and description;
 * Now; the tabs; and the Details beside them. Narrow, it is one column, the Details folded into one line before the tabs.
 * Wide, the Details span both rows while the first row keeps its content's height, so the tabs sit right under Now
 * whatever the Details' height, and stay put from tab to tab.
 */
export function TaskInTool(p: TaskInToolProps) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  return (
    <div className="@container">
      {p.onBack && <TasksViewHeader back={p.backLabel ?? 'Tasks'} onBack={p.onBack} title={p.headerTitle} />}
      {p.header}
      <div className="grid gap-x-6 gap-y-6 px-6 py-4 max-sm:px-3 @2xl:grid-cols-[minmax(0,1fr)_17rem] @2xl:grid-rows-[auto_1fr]">
        {/* An item of its own, so it stays in view for the whole page: over the Details' top, whose room for it is below;
            in one column, over everything, at the right. Its fill hides what scrolls under it. */}
        {p.actions && (
          <div data-testid="task-actions" className="sticky top-0 z-10 -mx-6 -mt-4 border-b border-border-subtle bg-surface-1 px-6 py-2 max-lg:hidden @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 @2xl:mr-0 @2xl:ml-[17px] @2xl:self-start @2xl:px-0 @2xl:py-4">
            <div className="ml-auto max-w-64 @2xl:max-w-none">{p.actions}</div>
          </div>
        )}
        <div className="min-w-0 space-y-4 @2xl:col-start-1 @2xl:row-start-1">
          <div className="space-y-1">
            {p.title}
            {/* The description's card stands a little apart from the title's line; with nothing in it, it takes no room. */}
            <div className="pt-2 empty:hidden">{p.description}</div>
          </div>
          {p.now}
        </div>
        <aside aria-label="Details" className={`space-y-4 border-border-subtle @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 @2xl:border-l @2xl:pl-4 ${p.actions ? 'lg:@2xl:pt-[69px]' : ''}`}>
          {p.detailsNote}
          <button
            type="button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(v => !v)}
            className={`flex min-h-11 w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-left text-small text-text-secondary @2xl:hidden ${FOCUS_RING}`}
          >
            <span className="font-medium text-text-primary">Details</span>
            {p.detailsMark}
            {p.detailsSummary && <span className="min-w-0 truncate">· {p.detailsSummary}</span>}
            {detailsOpen
              ? <ChevronUp size={14} aria-hidden className="ml-auto shrink-0 text-text-muted" />
              : <ChevronDown size={14} aria-hidden className="ml-auto shrink-0 text-text-muted" />}
          </button>
          <div className={`space-y-4 ${detailsOpen ? '' : 'hidden'} @2xl:block`}>{p.details}</div>
        </aside>
        <div className="min-w-0 @2xl:col-start-1 @2xl:row-start-2 @2xl:self-start">{p.tabs}</div>
      </div>
    </div>
  )
}

/** One fact: a small label over its value. */
export function TaskFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-micro font-medium uppercase tracking-wide text-text-muted">{label}</p>
      <div className="text-small text-text-primary">{children}</div>
    </div>
  )
}
