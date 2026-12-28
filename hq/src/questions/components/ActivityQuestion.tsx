import { useState } from 'react'
import { getQuestion, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { QuestionView } from '../operations'
import { QuestionCard } from './QuestionCard'

/** A question opened from its line in a task's Activity, with its answer, and Undo while that can still be taken back. */
export function ActivityQuestion({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useQuery(getQuestion, { questionId: id })
  const read = useBackgroundRead(query, { what: 'The question' })
  const [changed, setChanged] = useState<QuestionView | null>(null)
  const q = changed ?? query.data
  return (
    <div className="my-1 rounded-xl border border-border bg-card">
      {read.nudge && <div className="p-3">{read.nudge}</div>}
      {q ? <QuestionCard q={q} open onToggle={onClose} onChanged={setChanged} showProject={false} /> : !read.nudge && <p className="px-4 py-3 text-small text-text-muted">Loading…</p>}
    </div>
  )
}
