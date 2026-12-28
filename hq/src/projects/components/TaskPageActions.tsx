import type { ReactNode } from 'react'
import { Button, dayLabel, type Refusal } from '@agenthix/ui/primitives'
import { connectedAgentName, type ConnectedAgent, type OverflowItem } from '@agenthix/ui/tasks'
import type { PhoneAction } from '../../shared/layouts/phoneActions'
import { TaskRunButton } from './TaskRunAt'
import type { HeaderButton } from './taskPageState'

export const ASSIGN_AN_AGENT_FIRST = 'Assign an agent first'

/** One of the buttons at the top of the Details: they share the row's width, up to three beside ⋯. */
export const ACTION = 'min-w-0 flex-1 justify-center px-2!'

/** What the page's actions are drawn from. */
export interface TaskPageActionsInput {
  button: HeaderButton
  /** Why it cannot be run: it has no agent. */
  refusal?: string
  busy: boolean
  /** A request's card is on the page, with its own filled Approve. */
  requestShown: boolean
  talk: { label: string; open: () => void; refusal?: string } | null
  /** Steer beside Stop while a run goes, where the viewer may steer it (TaskSteer.tsx); `open` for the phone's ⋯. */
  steer?: { button: ReactNode; open: () => void; boxOpen?: boolean } | null
  menu: OverflowItem[]
  on: { runNow: () => void; runAt: () => void; stop: () => void; review: () => void }
}

const SECOND_WORD: Record<'review' | 'answer', string> = { review: 'Review', answer: 'Answer' }

/**
 * The page's one filled button (T1a, D6), first at the top of its Details: Run ▾ (Run now, Run at…), Stop with Steer
 * beside it, Run again, and Review or Answer, which take the person to Now. While a request's card shows its
 * own Approve, Review is outlined so the page keeps one filled button. Null where the state has none.
 */
export function taskPrimary(a: TaskPageActionsInput): ReactNode {
  const refusal: Refusal | undefined = a.refusal
    ? { reason: a.refusal, title: 'It can’t be run', detail: `${a.refusal}, under Agent in its details.` }
    : undefined
  switch (a.button) {
    case 'run':
      return <div className="flex-1"><TaskRunButton wide refusal={refusal} busy={a.busy} onRunNow={a.on.runNow} onRunAt={a.on.runAt} /></div>
    case 'stop':
      return (
        <>
          {/* While Steer's box is open, its Send is the page's one filled button. */}
          <Button className={ACTION} variant={a.steer?.boxOpen ? 'secondary' : 'primary'} disabled={a.busy} onClick={a.on.stop}>Stop</Button>
          {a.steer?.button}
        </>
      )
    case 'runAgain':
      return <Button className={ACTION} disabled={a.busy} refusal={refusal} onClick={a.on.runNow}>Run again</Button>
    case 'review':
    case 'answer':
      return <Button className={ACTION} variant={a.requestShown ? 'secondary' : 'primary'} onClick={a.on.review}>{SECOND_WORD[a.button]}</Button>
    default:
      return null
  }
}

/**
 * The same actions behind the phone top bar's ⋯ (spec, *The phone*): the main one first (Run now and Run at…, Stop,
 * Review), then Talk about this task, then ⋯'s own items.
 */
export function taskPhoneActions(a: TaskPageActionsInput): PhoneAction[] {
  const main: PhoneAction[] = a.button === 'run'
    ? [
        { label: 'Run now', onSelect: a.on.runNow, disabledWhy: a.refusal },
        { label: 'Run at…', hint: 'a date and time', onSelect: a.on.runAt, disabledWhy: a.refusal },
      ]
    : a.button === 'stop'
      ? [{ label: 'Stop', onSelect: a.on.stop }, ...(a.steer ? [{ label: 'Steer', onSelect: a.steer.open }] : [])]
      : a.button === 'runAgain' ? [{ label: 'Run again', onSelect: a.on.runNow, disabledWhy: a.refusal }]
        : a.button === 'review' || a.button === 'answer' ? [{ label: SECOND_WORD[a.button], onSelect: a.on.review }]
          : []
  return [
    ...main,
    ...(a.talk ? [{ label: a.talk.label, onSelect: a.talk.open, disabledWhy: a.talk.refusal }] : []),
    ...a.menu.filter(i => !i.phoneOnly && !(a.button === 'runAgain' && i.label === 'Run again')).map(i => ({
      label: i.label, hint: i.hint, danger: i.danger, disabledWhy: i.disabledReason, onSelect: () => void i.onSelect(),
    })),
  ]
}

/** The folded Details' one line on a phone: "In progress · Writer · Sprint 4 · High · 12 Nov". */
export function taskDetailsSummary(task: {
  priority: string; planFinish?: string | Date | null; assignedAgent: { name: string } | null; connectedAgent?: ConnectedAgent
}, status: string | null, sprint: string | null, now: Date): string {
  const priority = task.priority.charAt(0) + task.priority.slice(1).toLowerCase()
  return [status, task.assignedAgent?.name ?? (task.connectedAgent && connectedAgentName(task.connectedAgent)), sprint, priority, task.planFinish ? dayLabel(new Date(task.planFinish), now) : null].filter(Boolean).join(' · ')
}
