import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQuery, getSetupData, getMyWork, getNotifications, getAgents } from 'wasp/client/operations'
import { AppShell } from '../../shared/layouts/AppShell'
import { useShownName } from '../../demo/useShownName'
import { useUsername } from '../../shared/useUsername'
import { StaleLine, TryAgainKept } from '../../shared/StaleLine'
import { useMayWorkWhere } from '../../shared/hooks/useMayWork'
import { needsYou, type NotificationItem } from '../../notifications/notificationKinds'
import { taskHref } from '../../projects/planning/components/links'
import { IssuesSection } from '../../projects/work/components/IssuesSection'
import { NeedItem } from '../../projects/work/components/NeedItem'
import { useGoToList } from '../../projects/work/components/useGoToList'
import { useToday } from '../../projects/work/components/useToday'
import { WorkCounts } from '../../projects/work/components/WorkCounts'
import { NextSection, NowSection } from '../../projects/work/components/WorkSections'
import { lateCard, needCard, needUnread, runningCard, weekCard } from '../../projects/work/components/workWords'
import { placeOfNotice } from '../../projects/work/needPlaces'
import type { NeedRow } from '../../projects/work/needs'
import type { MyWork } from '../myWork'
import { greeting } from '../homeText'
import { KERNEL_HANDLE } from '../../agents/kernelGuards'
import { AskForNotices } from '../components/AskForNotices'
import { HomeAround } from '../components/HomeAround'
import { HomeMilestones, HomeProjects } from '../components/HomeProjects'
import { HomeQuestions } from '../components/HomeQuestions'
import { useMyQuestions } from '../../questions/components/useMyQuestions'
import { isWaiting } from '../../questions/questionWords'
import { NoticeRow } from '../components/NoticeRow'
import { FirstSuggestions } from '../components/FirstSuggestions'
import { PledgeCard } from '../components/PledgeCard'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { FLOATING_COMPOSER_ROOM, WithFloatingComposer } from '../../conversations/components/FloatingComposer'

// Runs start and end on their sites, not through an action here, so they are asked for again now and then.
const REFRESH_MS = 30_000

/**
 * Home (Home and Questions spec, Home and a project's overview): four counts, then what waits for the person's answer, what stopped,
 * what is in progress and what is next, over all their projects, and nothing to write in. A list with nothing in it isn't
 * shown. Writing is the chat's: while it is minimised a floating box sits at Home's foot (`FloatingComposer`), and the
 * page keeps its room whether the box is drawn or not, so nothing moves when the chat's state changes.
 */
export function HomePage() {
  const navigate = useNavigate()
  const username = useShownName(useUsername())
  const { now: day, args } = useToday()
  const now = new Date()
  const [answering, setAnswering] = useState(false)
  const { data: setup } = useQuery(getSetupData)
  const query = useQuery(getMyWork, args, { refetchInterval: REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'Your work', pollMs: REFRESH_MS })
  const work = query.data as MyWork | undefined
  const noticesQuery = useQuery(getNotifications)
  const noticesRead = useBackgroundRead(noticesQuery, { what: 'What stopped' })
  const questions = useMyQuestions()
  const mayWork = useMayWorkWhere()
  const { all, go } = useGoToList()
  const { data: agents } = useQuery(getAgents)
  const builtIn = (agents ?? []).find(a => a.handle === KERNEL_HANDLE) ?? null

  useEffect(() => {
    const o = setup as { isAdmin: boolean; setupComplete: boolean } | undefined
    if (o?.isAdmin && !o.setupComplete) navigate('/setup', { replace: true })
  }, [setup, navigate])

  const needs = work?.needs ?? []
  // A task's own request is told from the task: its notice isn't told beside it.
  const asked = new Set(needs.filter(n => n.kind === 'asks').map(n => n.task.key))
  const notices = ((noticesQuery.data ?? []) as NotificationItem[]).filter(n => needsYou(n) && !(n.task && asked.has(n.task.key)))
  const [askNotices, issueNotices] = [notices.filter(n => placeOfNotice(n.type) === 'question'), notices.filter(n => placeOfNotice(n.type) === 'issue')]
  const item = (row: NeedRow) => (
    <NeedItem key={row.task.id} row={row} now={now} project mayAct={mayWork(row.project.id)} opensAt={(r, waiting) => `${taskHref(r.task.key)}${waiting ? '?at=waiting' : ''}`} onChanged={() => void query.refetch()} />
  )
  const notice = (n: NotificationItem) => <NoticeRow key={n.id} n={n} onChanged={() => void noticesQuery.refetch()} />
  const asks = [...needs.filter(n => n.kind === 'asks').map(item), ...askNotices.map(notice)]
  const issues = [...needs.filter(n => n.kind !== 'asks').map(item), ...issueNotices.map(notice)]
  const open = (questions.query.data ?? []).filter(isWaiting)
  const stopped = asks.length + issues.length
  // Told as a number only once all of it is read.
  const unread = !questions.query.data || !noticesQuery.data
  const need = unread ? needUnread(!!questions.query.error || !!noticesQuery.error) : needCard(open.length + stopped, open.filter(q => q.holdsUpWork).length + stopped)
  const lists = { now, today: args.today, opensAt: (r: { key: string }) => taskHref(r.key), all, rest: '/tasks' }

  return (
    <AppShell>
      <WithFloatingComposer aside={answering}>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className={`relative mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-4 pt-6 ${FLOATING_COMPOSER_ROOM} lg:pt-8`}>
            <div>
              <h1 className="text-h1 font-medium text-text-primary">{greeting(day, username)}</h1>
              {/* The date's line has room beside it, so nothing below moves. */}
              <div className="mt-1 flex min-h-6 items-center justify-between gap-3">
                <p className="text-body text-text-secondary">{day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                <StaleLine reads={[read, questions.read, noticesRead]} className="min-w-0 max-sm:[&_[data-read-at]]:hidden" />
              </div>
              <HomeAround />
            </div>
            {read.failedWithoutData && <TryAgainKept>{read.nudge}</TryAgainKept>}
            {work && (
              <WorkCounts
                onGo={go}
                cards={[need, runningCard(work.counts, work.projects.some(p => !p.works)), lateCard(work.counts), weekCard(work.counts)]}
              />
            )}
            {!work && !read.nudge && <p className="text-small text-text-muted">Loading…</p>}
            <div className="grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-4 max-lg:grid-cols-1 lg:grid-rows-[auto_1fr]">
              <div className="flex min-w-0 flex-col gap-4 empty:hidden lg:col-start-1">
                <HomeQuestions of={questions} asks={asks} onAnswering={setAnswering} />
                {noticesRead.failedWithoutData && <TryAgainKept>{noticesRead.nudge}</TryAgainKept>}
                <IssuesSection rows={issues} />
                <AskForNotices />
              </div>
              {/* On a phone the projects follow what needs the person (H4). */}
              <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                {work && <HomeProjects projects={work.projects} more={work.moreProjects} />}
              </div>
              <div className="flex min-w-0 flex-col gap-4 lg:col-start-1">
                {work && <NowSection list={work.now} byProject {...lists} />}
                {work && <NextSection list={work.next} project {...lists} />}
                {work && <HomeMilestones projects={work.projects} today={args.today} />}
                <FirstSuggestions agent={builtIn} />
                <PledgeCard />
              </div>
            </div>
          </div>
        </div>
      </WithFloatingComposer>
    </AppShell>
  )
}
