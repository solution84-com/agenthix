import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { getStatusRoutine, turnOnStatusRoutine, useAction, useQuery } from 'wasp/client/operations'
import { describeSchedule } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button } from '@agenthix/ui/primitives'
import { placePath, type PlaceRef } from '../../projects/placeAddresses'
import { routineHref } from '../../projects/routines/routineAddresses'
import { askingRun, failedInARow, goingRun, runNowWhy, whenWords } from '../../projects/routines/routineWords'
import { LINK_BUTTON } from '../../projects/routines/routineStyles'
import { ownTimezone } from '../../projects/routines/scheduleDraft'
import { useRoutineActs } from '../../projects/routines/useRoutineActs'
import { useMe } from '../../projects/routines/useRoutineFacts'
import { useAttention } from '../../shared/components/AttentionDialog'
import { useWorkroomClock } from '../../projects/workroom/useWorkroomLive'
import { VIEWER_CANNOT_WORK } from '../../shared/hooks/useMayWork'
import { tryAgain } from '../../shared/failureWords'
import { HeadingLine } from '../../shared/layouts/HeadingLine'
import { refusalText } from '../../shared/refusal'
import type { RoutineSummary } from '../../shared/routineTypes'
import type { StatusRoutine as StatusRoutineRead } from '../statusRoutine'
import { STATUS_ROUTINE_CRON } from '../statusRoutineWords'
import { PLACE_REFRESH_MS } from '../words'

/** "At 18:00, Monday to Friday, Sydney time" inside a sentence. */
const inSentence = (schedule: string) => schedule.charAt(0).toLowerCase() + schedule.slice(1)

/** A reason that ends as a sentence does, once. */
const sentence = (reason: string) => reason.trim().replace(/(?<![.!?…])$/, '.')

/** What is happening with it now, said after who writes it and when. */
function nowWords(r: RoutineSummary, now: Date): string | null {
  if (r.pausedReason) return `Off: ${sentence(r.pausedReason)}`
  if (!r.enabled) return 'Off.'
  if (goingRun(r)) return 'It is being written now.'
  if (!r.agent) return 'Its agent has gone, so choose another.'
  if (askingRun(r)) return 'Its last run waits for an answer: press Change to see it.'
  if (failedInARow(r) > 0) {
    const why = r.lastRuns.find(run => run.state !== 'SKIPPED')?.reason
    return `Its last run failed${why ? `: ${sentence(why)}` : '.'}`
  }
  return r.nextDueAt ? `Next: ${whenWords(new Date(r.nextDueAt), now, { timeZone: r.timezone })}.` : null
}

/**
 * The routine that writes this page: off until one press turns it on, then who writes it and when, with write now, change
 * and turn off. `written` is whether the page has anything on it, which decides whether this is the page or a line of it.
 */
export function StatusRoutine({ projectId, place, agentsSection, written, pageLate = false }: {
  projectId?: string; place: PlaceRef; agentsSection: string; written: boolean
  /** The page itself says it is not up to date, which says it for this too. */
  pageLate?: boolean
}) {
  const navigate = useNavigate()
  const me = useMe()
  const { now } = useWorkroomClock()
  const query = useQuery(getStatusRoutine, projectId ? { projectId } : {}, { refetchInterval: PLACE_REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'Who writes this page', pollMs: PLACE_REFRESH_MS })
  const data = query.data as StatusRoutineRead | undefined
  const acts = useRoutineActs({ me, refetch: query.refetch })
  const turnOn = useAction(turnOnStatusRoutine)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)

  if (!data) return read.failedWithoutData ? <div className="px-4 py-3">{read.nudge}</div> : null
  const { routine, writer, noWriter, mayChange } = data

  const start = async () => {
    setBusy(true)
    try {
      await turnOn({ ...(projectId ? { projectId } : {}), timezone: ownTimezone() })
      await query.refetch()
    } catch (e) {
      attention.show({ title: 'It was not turned on', text: refusalText(e, 'That did not work. Nothing was changed.'), ...tryAgain(e, () => void start()) })
    } finally {
      setBusy(false)
    }
  }

  let title: string
  let text: ReactNode
  let actions: ReactNode = null
  if (routine) {
    const schedule = inSentence(routine.scheduleWords ?? routine.cron)
    const who = routine.agent?.name ?? 'an agent'
    const on = routine.enabled
    const state = nowWords(routine, now)
    const coming = on && !!routine.agent && !askingRun(routine) && failedInARow(routine) === 0
    title = !coming ? 'No status update yet' : goingRun(routine) ? 'The first update is being written' : 'The first update is on its way'
    text = on ? `${routine.agent?.name ?? 'An agent'} writes this page ${schedule}. ${state ?? ''}` : `${state} When it is on, ${who} writes this page ${schedule}.`
    if (mayChange) {
      const why = runNowWhy(routine, VIEWER_CANNOT_WORK)
      actions = (
        <>
          {on
            ? <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" disabled={!!why || acts.busyId === routine.id} title={why} onClick={() => void acts.runNow(routine)}>Write one now</Button>
            : <Button type="button" variant={written ? 'secondary' : 'primary'} size="sm" className="max-sm:min-h-11" disabled={acts.busyId === routine.id} onClick={() => void acts.change(routine, { enabled: true })}>Turn on</Button>}
          <Button type="button" variant="ghost" size="sm" className="max-sm:min-h-11" onClick={() => navigate(routineHref(place, routine.id))}>Change</Button>
          {on && <Button type="button" variant="ghost" size="sm" className="max-sm:min-h-11" disabled={acts.busyId === routine.id} onClick={() => void acts.change(routine, { enabled: false })}>Turn off</Button>}
        </>
      )
    }
  } else {
    title = 'No status update yet'
    const what = projectId ? "from this project's tasks and milestones" : "from your projects' tasks and milestones"
    if (!mayChange) {
      text = 'Nobody turned this on before the project closed.'
    } else if (writer) {
      const when = inSentence(describeSchedule(STATUS_ROUTINE_CRON, ownTimezone()) ?? '')
      text = written
        ? `${writer.name} can keep this page up to date, ${when}. You can change this later.`
        : `An agent can write one ${what}: how it's going, what's at risk and what was learned. ${writer.name} will write it ${when}. You can change this later.`
      actions = <Button type="button" variant={written ? 'secondary' : 'primary'} size={written ? 'sm' : undefined} className="max-sm:min-h-11" disabled={busy} onClick={() => void start()}>Turn on</Button>
    } else {
      text = noWriter === 'none'
        ? <>An agent can write one {what}, but none works here yet. <Link className={LINK_BUTTON} to={`${placePath(place)}?tool=${agentsSection}`}>Add an agent</Link></>
        : <>An agent can write one {what}, but those here can only read. <Link className={LINK_BUTTON} to={`${placePath(place)}?tool=${agentsSection}`}>See the agents</Link></>
    }
  }
  // Written through a connection in a closed project, or with nobody here to write it: there is nothing to say about a routine.
  if (written && !routine && (!writer || !mayChange)) return null

  return (
    <section aria-label="Who writes it" className={written
      ? 'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border-subtle px-4 py-2'
      : 'm-4 flex max-w-xl flex-col gap-3 rounded-lg border border-border-subtle p-5'}>
      {!written && <h3 className="text-h3 font-medium text-text-primary">{title}</h3>}
      <p role="status" className={`min-w-0 ${written ? 'flex-1 basis-64 text-small text-text-muted' : 'text-body text-text-secondary'}`}>{text}</p>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {!written && !routine && writer && <p className="text-small text-text-muted">A tool of yours can write it too, through a connection that may write pages.</p>}
      {!pageLate && <HeadingLine>{read.nudge}</HeadingLine>}
      {acts.dialog}
      {attention.dialog}
    </section>
  )
}
