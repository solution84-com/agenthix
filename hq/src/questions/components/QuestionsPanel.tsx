import { useState } from 'react'
import { PanelHead } from '../../shared/components/NotificationPanel/PanelHead'
import type { QuestionView } from '../operations'
import { inOrder, isWaiting, waitingWords } from '../questionWords'
import { QuestionRows } from './QuestionRows'
import { useMyQuestions } from './useMyQuestions'
import { useOpenQuestion } from './useOpenQuestion'
import { useSettledHere } from './useSettledHere'

const firstWaiting = (list: readonly QuestionView[]): string | null => inOrder(list).find(isWaiting)?.id ?? null

/** Those not `there` before go right under the open one instead of above it. */
export function newOnesUnder(list: readonly QuestionView[], openId: string | null, there: ReadonlySet<string>): QuestionView[] {
  const at = list.findIndex(q => q.id === openId)
  if (at < 0) return [...list]
  const above = list.slice(0, at)
  return [...above.filter(q => there.has(q.id)), list[at]!, ...above.filter(q => !there.has(q.id)), ...list.slice(at + 1)]
}

/**
 * The person's open questions over the page they are on, answered there: Home's list and its form. The first is open,
 * and once it is settled, the next; the settled one stays, with its Undo, until the panel is closed.
 */
export function QuestionsPanel() {
  const { query, read } = useMyQuestions()
  // Chosen once, when they are first read: a question that comes in later never closes the one they are writing in.
  const [openId, setOpenId] = useState<string | null | undefined>(undefined)
  if (openId === undefined && query.data) setOpenId(firstWaiting(query.data))
  // Those there when the open one was opened: a more urgent one that comes in later stands under it until then, so that the form stays put.
  const [there, setThere] = useState<ReadonlySet<string>>(new Set())
  if (openId && !there.has(openId) && query.data) setThere(new Set([...there, openId, ...query.data.map(q => q.id)]))
  const { shown, keep, keepAsOf } = useSettledHere({ given: query.data, givenAt: query.dataUpdatedAt, order: list => newOnesUnder(inOrder(list), openId ?? null, there), openId: openId ?? null })
  useOpenQuestion(openId ?? null, keepAsOf)
  const open = (id: string | null) => { setOpenId(id); setThere(new Set(shown.map(q => q.id))) }
  const waiting = shown.filter(isWaiting)
  const changed = (q: QuestionView, refused = false) => {
    keep(q)
    // Only if it is still the open one: they may have gone on to another while it was sent.
    if (!refused && q.state !== 'OPEN') setOpenId(was => (was === q.id ? firstWaiting(shown.filter(x => x.id !== q.id)) : was))
  }
  return (
    <div className="flex h-full flex-col">
      <PanelHead title="Questions" action={query.data && read.nudge ? <span className="min-w-0 max-sm:[&_[data-read-at]]:hidden">{read.nudge}</span> : waiting.length > 0 && <span className="shrink-0 text-small text-text-secondary">{waitingWords(waiting)}</span>} />
      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {!query.data && read.nudge && <div className="px-4 py-2">{read.nudge}</div>}
        {!query.data && !read.nudge && <p className="px-4 py-3 text-small text-text-muted">Loading…</p>}
        {query.data && shown.length === 0 && <p className="py-16 text-center text-small text-text-muted">No questions wait for you.</p>}
        <QuestionRows questions={shown} openId={openId ?? null} onToggle={id => open(openId === id ? null : id)} onChanged={changed} showProject />
      </div>
    </div>
  )
}
