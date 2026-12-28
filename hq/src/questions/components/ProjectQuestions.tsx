import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { getProjectQuestions, useQuery } from 'wasp/client/operations'
import { FOCUS_RING_INSET } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { TryAgainKept } from '../../shared/StaleLine'
import { GroupLine, Section, ShowMore } from '../../projects/work/components/Section'
import type { QuestionView } from '../operations'
import { SETTLED_MAX, SETTLED_PAGE } from '../questionArgs'
import { inOrder, waitingWords } from '../questionWords'
import { QuestionCard } from './QuestionCard'
import { QuestionRows, QUESTIONS_ID } from './QuestionRows'
import { useOpenQuestion } from './useOpenQuestion'
import { useSettledHere } from './useSettledHere'

const POLL_MS = 30_000

/** A project's open questions, for its Overview's counts and its list: one read. */
export function useProjectQuestions(projectId: string) {
  const query = useQuery(getProjectQuestions, { projectId }, { refetchInterval: POLL_MS })
  const read = useBackgroundRead(query, { what: 'Its questions', pollMs: POLL_MS })
  return { query, read, open: (query.data?.questions ?? []) as QuestionView[], answered: query.data?.answered ?? 0, withdrawn: query.data?.withdrawn ?? 0 }
}

/**
 * A project's questions (N3, N7): the reader's own, then those that wait for others, each with who has to answer, and
 * last those answered or withdrawn. `asks`: the runs' requests for an okay, the reader's and others'.
 */
export function ProjectQuestions({ projectId, of, asks, othersAsks }: {
  projectId: string
  of: ReturnType<typeof useProjectQuestions>
  asks: readonly ReactNode[]
  othersAsks: readonly ReactNode[]
}) {
  const { query, read, open, answered, withdrawn } = of
  const [openId, setOpenId] = useState<string | null>(null)
  const failedRead = read.failedWithoutData ? read.nudge : null
  const { shown, keep, keepAsOf } = useSettledHere({ given: query.data ? open : undefined, givenAt: query.dataUpdatedAt, order: inOrder, openId })
  useOpenQuestion(openId, keepAsOf)
  // Taken back in the settled ones below: it waits again, so it goes on here, open, and the focus with it, unless the
  // person has gone on to something else meanwhile.
  const [back, setBack] = useState<{ id: string; at: number } | null>(null)
  const takenBack = (q: QuestionView, goThere: boolean) => {
    keep(q)
    if (goThere) { setOpenId(q.id); setBack(was => ({ id: q.id, at: (was?.at ?? 0) + 1 })) }
  }
  const [own, others] = [shown.filter(q => q.forMe), shown.filter(q => !q.forMe)]
  const waiting = own.filter(q => q.state === 'OPEN' && !q.closed)
  if (shown.length + asks.length + othersAsks.length + answered + withdrawn === 0 && !failedRead) return null
  const rows = (questions: readonly QuestionView[], more: readonly ReactNode[]) => (
    <QuestionRows questions={questions} asks={more} openId={openId} onToggle={id => setOpenId(was => (was === id ? null : id))} onChanged={keep} showProject={false} named={back?.id} namedAt={back?.at} />
  )
  const toAnswer = [...waiting, ...asks.map(() => ({ estimateMinutes: null }))]
  return (
    <Section id={QUESTIONS_ID} title="Questions" note={toAnswer.length > 0 ? waitingWords(toAnswer) : undefined}>
      {failedRead && <TryAgainKept className="px-4 pb-3">{failedRead}</TryAgainKept>}
      {rows(own, asks)}
      {others.length + othersAsks.length > 0 && <><GroupLine>Waiting for others</GroupLine>{rows(others, othersAsks)}</>}
      {answered + withdrawn > 0 && <Settled projectId={projectId} answered={answered} withdrawn={withdrawn} onTakenBack={takenBack} />}
    </Section>
  )
}

function Settled({ projectId, answered, withdrawn, onTakenBack }: { projectId: string; answered: number; withdrawn: number; onTakenBack: (q: QuestionView, goThere: boolean) => void }) {
  const count = answered + withdrawn
  const title = withdrawn === 0 ? 'Answered' : answered === 0 ? 'Withdrawn' : 'Answered or withdrawn'
  const [open, setOpen] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [shown, setShown] = useState(SETTLED_PAGE)
  const whole = useRef<HTMLDivElement>(null)
  const rows = useRef<HTMLUListElement>(null)
  const focusIsHere = () => document.activeElement === document.body || !!whole.current?.contains(document.activeElement)
  const query = useQuery(getProjectQuestions, { projectId, answered: true, shown }, { enabled: open, keepPreviousData: true })
  const read = useBackgroundRead(query, { what: 'The settled questions' })
  // One settled or withdrawn while the list is open joins it.
  const { refetch } = query
  useEffect(() => { if (open) void refetch() }, [count]) // eslint-disable-line react-hooks/exhaustive-deps -- only when the count moves
  // What was read stays when Show more could not read further.
  const lastRead = useRef<{ list?: QuestionView[]; at: number }>({ at: 0 })
  if (query.data) lastRead.current = { list: query.data.questions as QuestionView[], at: query.dataUpdatedAt }
  const { list: given, at: givenAt } = lastRead.current
  const { shown: known, keep } = useSettledHere({ given, givenAt, order: newestFirst, openId })
  // One that waits again is no longer settled: it is in the list above.
  const list = known.filter(q => q.state !== 'OPEN')
  const changed = (q: QuestionView) => { keep(q); if (q.state === 'OPEN') onTakenBack(q, focusIsHere()) }
  // The first that Show more uncovered: the button that had the focus may be gone.
  const lastBefore = useRef<string | null>(null)
  useEffect(() => {
    const next = lastBefore.current === null ? 0 : list.findIndex(q => q.id === lastBefore.current) + 1
    if (next === 0 || next >= list.length) return
    if (focusIsHere()) rows.current?.children[next]?.querySelector<HTMLElement>('button')?.focus()
    lastBefore.current = null
  }, [list.length]) // eslint-disable-line react-hooks/exhaustive-deps -- only when rows come
  return (
    <div ref={whole} className="border-t border-border-subtle">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left text-small text-text-secondary hover:bg-surface-2 ${FOCUS_RING_INSET}`}>
        <span>{title} · {count}</span><ChevronDown size={16} aria-hidden className={open ? 'rotate-180' : ''} />
      </button>
      {open && read.nudge && <div className="px-4 pb-3">{read.nudge}</div>}
      {open && !given && !read.nudge && <p className="px-4 pb-3 text-small text-text-muted">Loading…</p>}
      {open && given && (
        <>
          <ul ref={rows}>
            {list.map(q => (
              <li key={q.id} className="border-t border-border-subtle">
                <QuestionCard q={q} open={openId === q.id} onToggle={() => setOpenId(was => (was === q.id ? null : q.id))} onChanged={changed} showProject={false} />
              </li>
            ))}
          </ul>
          {count > shown && shown < SETTLED_MAX && <ShowMore count={Math.min(count - shown, SETTLED_PAGE)} what="questions" onClick={() => { lastBefore.current = list.at(-1)?.id ?? null; setShown(shown + SETTLED_PAGE) }} />}
        </>
      )}
    </div>
  )
}

/** The last settled first. */
const newestFirst = (list: readonly QuestionView[]) => [...list].sort((a, b) => (b.settledAt ?? '').localeCompare(a.settledAt ?? ''))
