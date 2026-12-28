import { useState, type ReactNode } from 'react'
import { finishProjectSprint, useAction } from 'wasp/client/operations'
import { isFinal } from '@agenthix/ui/attention'
import { keepFocus } from '../../shared/keepFocus'
import { useAttention } from '../../shared/components/AttentionDialog'
import { refusalText } from '../../shared/refusal'
import type { ProjectSprints } from '../projectSprintView'
import { FinishSprintDialog } from './SprintDialogs'

/**
 * Finish the sprint in progress, from Sprints and from a project's Overview (Home and Questions spec, P1): asked first while a task isn't
 * done. A refusal is final: the series changed under the page, so it is read again, not retried.
 */
export function useFinishSprint(series: ProjectSprints | undefined, readAgain: () => void): { finish: () => void; dialog: ReactNode } {
  const finishIt = useAction(finishProjectSprint)
  const attention = useAttention()
  const [asking, setAsking] = useState(false)
  const current = series?.current ?? null
  const next = series?.upcoming[0]
  const open = current ? current.counts.total - current.counts.DONE : 0

  const run = (sprint: NonNullable<typeof current>, unfinished?: 'next' | 'none') => {
    setAsking(false)
    finishIt({ projectId: sprint.projectId, sprintId: sprint.id, unfinished }).then(readAgain, err => {
      if (isFinal(err)) readAgain()
      const already = refusalText(err).includes('finished already')
      attention.show({ title: already ? `${sprint.title} was already finished` : `${sprint.title} was not finished`, text: refusalText(err), retry: isFinal(err) ? undefined : () => run(sprint, unfinished) })
    })
  }
  return {
    finish: () => {
      if (!current) return
      keepFocus()
      if (open === 0) run(current)
      else setAsking(true)
    },
    dialog: (
      <>
        {asking && current && (
          <FinishSprintDialog
            title={current.title} done={current.counts.DONE} open={open}
            next={next ? { title: next.title, startDate: next.startDate, finishDate: next.finishDate } : { title: `Sprint ${current.number + 1}` }}
            onCancel={() => setAsking(false)}
            onFinish={unfinished => run(current, unfinished)}
          />
        )}
        {attention.dialog}
      </>
    ),
  }
}
