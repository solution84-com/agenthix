import { Link, useLocation } from 'react-router'
import { useQuery, getMyTaskList } from 'wasp/client/operations'
import { FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { NO_COUNTS, scorecardsOf, todayText } from '@agenthix/ui/tasks'
import type { TaskListCounts } from '@agenthix/ui/tasks'
import { ReadFailedLine } from '../../siteRead'
import { isCurrent } from './listPanelView'

const hrefOf = (card: string | null) => (card ? `/tasks?view=${card}` : '/tasks')

/**
 * Your tasks' own section (places.md §4 item 3): its filters, as the Your tasks page has its cards, each with its count
 * over the same tasks (`getMyTaskList`, read for its counts alone). Done is not open work and carries no count. The
 * filters are there before the counts are read; a read that failed says so in one line, with Try again.
 */
export function YourTaskFilters() {
  const { pathname, search } = useLocation()
  const read = useQuery(getMyTaskList, { today: todayText(new Date()), limit: 1 })
  const counts = (read.data as { counts?: TaskListCounts } | undefined)?.counts
  return (
    <div>
      <ul aria-label="Your tasks filters" className="space-y-0.5">
        {scorecardsOf(counts ?? NO_COUNTS, 'mine').map((c) => {
          const href = hrefOf(c.card)
          const here = isCurrent(href, pathname, search, true)
          const count = counts && c.card !== 'done' && c.count > 0 ? c.count : null
          return (
            <li key={c.card ?? 'all'}>
              <Link
                to={href}
                aria-current={here ? 'page' : undefined}
                className={`flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-body ${FOCUS_RING_INSET} ${here ? ROW_CHOSEN : ROW_ITEM}`}
              >
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
                {count !== null && <span data-testid="panel-count" className="shrink-0 pl-2 text-small tabular-nums text-text-muted">{count}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
      {read.error && !read.data && <div className="px-2 pt-1"><ReadFailedLine error={read.error} what="Your tasks" retry={() => { void read.refetch() }} /></div>}
    </div>
  )
}
