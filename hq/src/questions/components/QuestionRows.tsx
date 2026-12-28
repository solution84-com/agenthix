import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ShowMore } from '../../projects/work/components/Section'
import type { QuestionView } from '../operations'
import { QuestionCard } from './QuestionCard'

export const QUESTIONS_ID = 'questions'
const FIRST = 5

/**
 * Questions, one line each, the first few and then Show more (N1). `asks`: what else waits for an answer and is no
 * question's card, such as a run's request for an okay; each holds up its work, so they follow the questions that do.
 */
export function QuestionRows({ questions, asks = [], openId, onToggle, onChanged, showProject, named = null, namedAt }: {
  /** In order. */
  questions: readonly QuestionView[]
  asks?: readonly ReactNode[]
  openId: string | null
  onToggle: (id: string) => void
  onChanged: (q: QuestionView, refused?: boolean) => void
  showProject: boolean
  /** The one a notice named, which the page goes to. */
  named?: string | null
  /** Moves on each time it is named, so that the same one can be gone to again. */
  namedAt?: number
}) {
  const [all, setAll] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  // The first that Show more uncovered: the button that had the focus is gone.
  const uncovered = useRef(0)
  useEffect(() => {
    if (!all) return
    const next = list.current?.children[uncovered.current]?.querySelector<HTMLElement>('button, a')
    next?.focus({ preventScroll: true })
    // Clear of what floats over the page's foot on a phone.
    next?.scrollIntoView?.({ block: 'center' })
  }, [all])
  const inList = named !== null && questions.some(q => q.id === named)
  // Gone to once each time it is named: one that leaves the list and comes back later takes nobody from what they do.
  const goneTo = useRef<string | null>(null)
  useEffect(() => {
    if (named === null) goneTo.current = null
    const naming = `${named} ${namedAt ?? ''}`
    if (!inList || goneTo.current === naming) return
    const at = [...(list.current?.children ?? [])].find(li => (li as HTMLElement).dataset.question === named)
    if (!at) return
    goneTo.current = naming
    at.scrollIntoView?.({ block: 'start' })
    at.querySelector('button')?.focus({ preventScroll: true })
  }, [named, namedAt, inList])

  const card = (q: QuestionView) => ({
    stays: q.id === openId || q.state !== 'OPEN',
    row: (
      <li key={q.id} data-question={q.id} className="scroll-mt-4 border-t border-border-subtle">
        <QuestionCard q={q} open={openId === q.id} onToggle={() => onToggle(q.id)} onChanged={onChanged} onActing={onChanged} showProject={showProject} />
      </li>
    ),
  })
  // The runs' requests stand between what holds up work and what doesn't; without any, the order is the list's own.
  const rows = asks.length === 0 ? questions.map(card) : [
    ...questions.filter(q => q.holdsUpWork).map(card), ...asks.map(row => ({ stays: false, row })), ...questions.filter(q => !q.holdsUpWork).map(card),
  ]
  const shown = all ? rows : rows.filter((r, i) => i < FIRST || r.stays)
  const more = () => { uncovered.current = Math.max(0, rows.findIndex(r => !shown.includes(r))); setAll(true) }
  return (
    <>
      <ul ref={list}>{shown.map(r => r.row)}</ul>
      {rows.length > shown.length && <ShowMore count={rows.length - shown.length} what="questions" onClick={more} />}
    </>
  )
}
