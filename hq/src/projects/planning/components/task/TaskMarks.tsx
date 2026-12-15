import { TaskTypePill } from '@agenthix/ui/tasks'
import { RiskPill } from '../marks'

/**
 * A task's type, key and At risk in one line, as a row or a card of the lists has them, under its title on the page. The
 * type isn't a control here: it is changed in Details. Why it is at risk stays in Details, and shows as the pill's tooltip.
 */
export function TaskMarks({ type, taskKey, atRisk }: {
  type: { name: string; kind: string } | null | undefined
  taskKey: string
  atRisk: string | null | undefined
}) {
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-micro text-text-muted" data-testid="task-marks">
      {type && <TaskTypePill name={type.name} kind={type.kind} />}
      <span className="shrink-0">{taskKey}</span>
      {atRisk && <RiskPill why={atRisk} />}
    </p>
  )
}
