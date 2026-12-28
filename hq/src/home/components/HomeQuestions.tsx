import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { getQuestion, useQuery } from 'wasp/client/operations'
import { isFinal } from '@agenthix/ui/attention'
import { TryAgainKept } from '../../shared/StaleLine'
import { ReadFailedLine } from '../../shared/siteRead'
import { Section } from '../../projects/work/components/Section'
import type { QuestionView } from '../../questions/operations'
import { QuestionCard } from '../../questions/components/QuestionCard'
import { QuestionRows, QUESTIONS_ID } from '../../questions/components/QuestionRows'
import { QUESTIONS_POLL_MS, type useMyQuestions } from '../../questions/components/useMyQuestions'
import { useSettledHere } from '../../questions/components/useSettledHere'
import { inOrder, isWaiting, waitingWords } from '../../questions/questionWords'

/**
 * What waits for the person's answer, answered here: the questions agents asked, and `asks`, the runs' requests. A
 * notice opens Home at its own question (`?question=`), settled since or not; one for somebody else that they may read
 * shows by itself, to read. With none, and none asked for, it takes no room. `onAnswering` says whether one is open to
 * be answered.
 */
export function HomeQuestions({ of, asks, onAnswering }: { of: ReturnType<typeof useMyQuestions>; asks: readonly ReactNode[]; onAnswering?: (on: boolean) => void }) {
  const { query, read } = of
  const [params, setParams] = useSearchParams()
  const named = params.get('question')
  const [openId, setOpenId] = useState<string | null>(named)
  const { shown, keep } = useSettledHere({ given: query.data, givenAt: query.dataUpdatedAt, order: inOrder, openId })
  const inList = named !== null && shown.some(q => q.id === named)
  // One the list hasn't: settled already, or not theirs to see. And the open one is read by itself, so that one closed
  // from a chat says so here instead of leaving the list.
  const watched = openId ?? (inList ? null : named)
  const one = useQuery(getQuestion, { questionId: watched ?? '' }, { enabled: watched !== null, refetchInterval: QUESTIONS_POLL_MS })
  useEffect(() => { if (one.data && one.data.forMe) keep(one.data as QuestionView) }, [one.data, keep])
  useEffect(() => { if (named) setOpenId(named) }, [named])

  const waiting = shown.filter(isWaiting)
  const answering = waiting.some(q => q.id === openId)
  useEffect(() => { onAnswering?.(answering) }, [answering, onAnswering])
  // Told that it is gone only when HQ says so; no answer from HQ is no news of it.
  const failed = named !== null && !inList && !one.data ? one.error : null
  const gone = !!failed && isFinal(failed)
  const unread = !!failed && !gone && !read.nudge
  const others = named !== null && one.data && one.data.id === named && !one.data.forMe ? one.data as QuestionView : null
  const failedRead = read.failedWithoutData ? read.nudge : null
  const nothing = shown.length + asks.length === 0 && !failedRead && !gone && !unread
  const toAnswer = [...waiting, ...asks.map(() => ({ estimateMinutes: null }))]
  const toggle = (id: string) => {
    setOpenId(was => (was === id ? null : id))
    if (named) setParams(p => { const next = new URLSearchParams(p); next.delete('question'); return next }, { replace: true })
  }
  return (
    <>
      {others && <SomeoneElses q={others} />}
      {!nothing && (
        <Section id={QUESTIONS_ID} title="Questions" note={!failedRead && toAnswer.length > 0 ? waitingWords(toAnswer) : undefined}>
          {failedRead && <TryAgainKept className="px-4 pb-3">{failedRead}</TryAgainKept>}
          {unread && <div className="px-4 pb-3"><ReadFailedLine error={failed} what="The question you opened" retry={() => { void one.refetch() }} /></div>}
          {gone && <p role="status" className="border-t border-border-subtle px-4 py-3 text-small text-text-secondary">That question isn’t there any more, or you can no longer see it.</p>}
          <QuestionRows questions={shown} asks={asks} openId={openId} onToggle={toggle} onChanged={keep} showProject named={named} />
        </Section>
      )}
    </>
  )
}

/** A question for somebody else, opened by its address: whose it is, and what it says. */
function SomeoneElses({ q }: { q: QuestionView }) {
  const [open, setOpen] = useState(true)
  return (
    <section aria-labelledby="someones-question" className="rounded-xl border border-border bg-card">
      <h2 id="someones-question" className="px-4 py-3 text-body font-medium text-text-primary">A question for {q.forName}</h2>
      <div className="border-t border-border-subtle"><QuestionCard q={q} open={open} onToggle={() => setOpen(was => !was)} onChanged={() => {}} /></div>
    </section>
  )
}
