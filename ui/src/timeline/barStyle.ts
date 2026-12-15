import type { TimelineTaskData } from './types'

interface BarTone { bar: string; slice: string }

const NOT_UNDER_WAY = 'bg-surface-3 border-border'

/** A bar's colour says its state; tokens only. What its agent is doing isn't drawn here. */
export function barTone(task: Pick<TimelineTaskData, 'state'>): BarTone {
  if (task.state === 'DONE') return { bar: 'bg-success/20 border-success/50', slice: 'bg-success' }
  if (task.state === 'IN_PROGRESS') return { bar: 'bg-accent/20 border-accent/50', slice: 'bg-accent' }
  return { bar: NOT_UNDER_WAY, slice: 'bg-text-muted' }
}

/** The lighter bar over its subtasks' dates: one not under way has a firmer edge, or it would fade into the page. */
export const spreadTone = (task: Parameters<typeof barTone>[0]): string => {
  const { bar } = barTone(task)
  return bar === NOT_UNDER_WAY ? 'bg-surface-3 border-border-strong' : bar
}
