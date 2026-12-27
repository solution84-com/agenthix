import { useState } from 'react'
import { getTaskQuestions, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { WaitsForMark, type TaskWaitsFor } from '@agenthix/ui/tasks'
import type { QuestionView } from '../operations'
import { inOrder, waitsForOf } from '../questionWords'
import { QuestionCard } from './QuestionCard'
import { useOpenQuestion } from './useOpenQuestion'
import { useSettledHere } from './useSettledHere'

const POLL_MS = 30_000

/** Whom the task waits for, as its own page says it beside its status: read with its questions, so the two agree. */
export function TaskWaitsForMark({ taskId, className }: { taskId: string; className?: string }) {
  const { data } = useQuery(getTaskQuestions, { taskId }, { refetchInterval: POLL_MS })
  const waitsFor: TaskWaitsFor = waitsForOf(data ?? [])
  return <WaitsForMark waitsFor={waitsFor} className={className} />
}

/**
 * The open questions about a task, above its subtasks (Q11): the reader's own first, the first of those open. One settled
 * here stays, with its Undo, until they leave the page. With none it takes no room: its Activity keeps them.
 */
export function TaskQuestions({ taskId }: { taskId: string }) {
  const query = useQuery(getTaskQuestions, { taskId }, { refetchInterval: POLL_MS })
  const read = useBackgroundRead(query, { what: 'Its questions', pollMs: POLL_MS })
  const open = query.data?.filter(q => q.state === 'OPEN')
  // Chosen once, when they are first read: a question that comes in later never closes the one they are writing in.
  const [openId, setOpenId] = useState<string | null | undefined>(undefined)
  if (openId === undefined && open) setOpenId(firstOwn(open))
  const { shown, keep, keepAsOf } = useSettledHere({ given: open, givenAt: query.dataUpdatedAt, order: ownFirst, openId: openId ?? null })
  useOpenQuestion(openId ?? null, keepAsOf)
  if (shown.length === 0 && !read.nudge) return null
  const changed = (q: QuestionView, refused = false) => {
    keep(q)
    // Only if it is still the open one: they may have gone on to another while it was sent.
    if (!refused && q.state !== 'OPEN') setOpenId(was => (was === q.id ? firstOwn(shown.filter(x => x.id !== q.id)) : was))
  }
  return (
    <section aria-labelledby="task-questions" className="relative rounded-xl border border-border bg-card">
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 px-4 py-2">
        <h2 id="task-questions" className="text-body font-medium text-text-primary">Questions</h2>
        <WaitsForMark waitsFor={waitsForOf(shown)} className="ml-auto" />
      </div>
      {read.nudge && <div className="px-4 pb-3">{read.nudge}</div>}
      <ul>
        {shown.map(q => (
          <li key={q.id} className="border-t border-border-subtle">
            <QuestionCard q={q} open={openId === q.id} onToggle={() => setOpenId(was => (was === q.id ? null : q.id))} onChanged={changed} onActing={keep} showProject={false} />
          </li>
        ))}
      </ul>
    </section>
  )
}

const ownFirst = (list: readonly QuestionView[]) => {
  const sorted = inOrder(list)
  return [...sorted.filter(q => q.forMe), ...sorted.filter(q => !q.forMe)]
}
const firstOwn = (list: readonly QuestionView[]): string | null => ownFirst(list).find(q => q.forMe && q.state === 'OPEN')?.id ?? null
