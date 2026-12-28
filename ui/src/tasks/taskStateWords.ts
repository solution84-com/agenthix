/**
 * A task's state, in the one set of words every place uses (T1): the Tasks list, a board card, the task page's
 * header, the Runs tab and the Runs badge's tooltip. Each state that needs the reader has exactly one next step.
 *
 * Needs your okay · Asked you something · Failed · <short reason> · Running · N min · Waiting · Not started ·
 * Finished · Done. A task that waits on someone else reads Waiting, with whom: "Waiting · needs Sam Okafor's okay";
 * one whose run waits for another agent's answer, "Waiting · for another agent's answer".
 */
import { durationText, plainReason, type StateTone } from './taskGroups'

/** Stored on a task blocked for a tool request (hq's taskExecutionReasons): it waits for an okay. */
const APPROVAL_REASON = 'Awaiting tool approval'

/**
 * Stored on a task whose last run waits for another agent's answer (hq's `WAITING_FOR_ANSWER_REASON`; a test in hq
 * holds the two equal). Nothing failed: the answer starts its next run, so it has no next step.
 */
export const WAITING_FOR_ANSWER_REASON = 'Waiting for an answer from another agent'
/** The same, for a person's answer to a question its last run asked (hq's `WAITING_FOR_PERSON_REASON`). */
export const WAITING_FOR_PERSON_REASON = 'Waiting for an answer to its question'

/**
 * How hq's reason starts on a task whose start is held until a member has read what someone changed in it: "Waiting for
 * you: Mia changed what it says". Nothing failed: the reason is the words, and Review lets it go on.
 */
export const UNREAD_REASON_START = 'Waiting for you: '

/**
 * Stored on a task held because the person it is for could no longer work in its project (hq's `LOST_ACCESS_REASON`; a test
 * in hq holds the two to it). Nothing failed, and nothing runs until somebody chooses its next owner.
 */
export const LOST_ACCESS_REASON_START = 'the person this task is done on behalf of can no longer work in its project'

/** Stored on a start held until the owner somebody else chose has read the task (hq's `NEW_OWNER_REASON`). Nothing failed. */
export const NEW_OWNER_REASON = 'Waiting for its new owner to read it'

export type TaskStateKind = 'okay' | 'question' | 'unread' | 'failed' | 'running' | 'waiting' | 'notStarted' | 'finished' | 'done'

export type TaskNextStep = 'review' | 'answer' | 'runAgain'

/** What waits for a person: an approval or a question, for the reader or for someone they can name. */
export type TaskWaitsOn = { what: 'okay' | 'answer'; who: 'you' | { name: string } }

export type TaskStateInput = {
  /** Null to someone who doesn't see the work: nothing is said of a run. */
  runState: string | null
  runStateReason?: string | null
  /** It is in a done column (its status is DONE). */
  done: boolean
  /** What waits for a person on it, when something does. */
  waitsOn?: TaskWaitsOn | null
  /** When its running run started. */
  workingSince?: string | Date | null
  /** Its latest run completed (worked out from its runs): with nothing queued, it is Finished. */
  latestRunCompleted?: boolean
}

export type TaskStateWords = {
  kind: TaskStateKind
  /** What the row, chip or header says. */
  text: string
  tone: StateTone
  /** A failure's full sentence, for its tooltip and the task page; null otherwise. */
  fullReason: string | null
  nextStep: TaskNextStep | null
  /** The next step's button: Review, Answer, Run again. */
  nextStepLabel: string | null
}

export const TASK_STATE_WORDS: Record<TaskStateKind, string> = {
  okay: 'Needs your okay',
  question: 'Asked you something',
  unread: 'Waiting for you',
  failed: 'Failed',
  running: 'Running',
  waiting: 'Waiting',
  notStarted: 'Not started',
  finished: 'Finished',
  done: 'Done',
}

const NEXT_STEP_LABELS: Record<TaskNextStep, string> = { review: 'Review', answer: 'Answer', runAgain: 'Run again' }

/** The words before the first dash or full stop of a reason: "model overloaded", for "Model overloaded — retry later". */
function shortReason(reason: string): string {
  const plain = plainReason(reason)
  const cut = plain.split(/ — |\. |: /)[0].trim()
  const short = cut.length > 40 ? `${cut.slice(0, 39).trimEnd()}…` : cut
  return short.charAt(0).toLowerCase() + short.slice(1)
}

function words(kind: TaskStateKind, tone: StateTone, extra: { text?: string; fullReason?: string | null; nextStep?: TaskNextStep | null } = {}): TaskStateWords {
  const nextStep = extra.nextStep ?? null
  return {
    kind, tone,
    text: extra.text ?? TASK_STATE_WORDS[kind],
    fullReason: extra.fullReason ?? null,
    nextStep,
    nextStepLabel: nextStep ? NEXT_STEP_LABELS[nextStep] : null,
  }
}

function waitingOnSomeone(waitsOn: TaskWaitsOn & { who: { name: string } }): TaskStateWords {
  return words('waiting', 'muted', { text: `Waiting · needs ${waitsOn.who.name}’s ${waitsOn.what === 'okay' ? 'okay' : 'answer'}` })
}

export function taskStateWords(t: TaskStateInput, now: Date = new Date()): TaskStateWords {
  if (t.done) return words('done', 'muted')
  const waitsOn = t.waitsOn ?? (t.runState === 'RUN_BLOCKED' && t.runStateReason?.startsWith(APPROVAL_REASON) ? { what: 'okay' as const, who: 'you' as const } : null)
  if (waitsOn) {
    if (waitsOn.who !== 'you') return waitingOnSomeone({ ...waitsOn, who: waitsOn.who })
    return waitsOn.what === 'okay'
      ? words('okay', 'needs', { nextStep: 'review' })
      : words('question', 'needs', { nextStep: 'answer' })
  }
  if (t.runState === 'RUN_BLOCKED' && t.runStateReason === WAITING_FOR_ANSWER_REASON) {
    return words('waiting', 'muted', { text: `${TASK_STATE_WORDS.waiting} · for another agent’s answer` })
  }
  if (t.runState === 'RUN_BLOCKED' && t.runStateReason === WAITING_FOR_PERSON_REASON) {
    return words('waiting', 'muted', { text: `${TASK_STATE_WORDS.waiting} · for an answer to its question` })
  }
  if (t.runState === 'RUN_BLOCKED' && t.runStateReason?.startsWith(UNREAD_REASON_START)) {
    return words('unread', 'needs', { text: t.runStateReason, nextStep: 'review' })
  }
  if (t.runState === 'RUN_BLOCKED' && t.runStateReason === NEW_OWNER_REASON) {
    return words('unread', 'needs', { text: NEW_OWNER_REASON, nextStep: 'review' })
  }
  if (t.runState === 'RUN_BLOCKED' && t.runStateReason?.startsWith(LOST_ACCESS_REASON_START)) {
    return words('waiting', 'needs', { text: `${TASK_STATE_WORDS.waiting} · it needs another owner` })
  }
  if (t.runState === 'RUN_FAILED' || t.runState === 'RUN_BLOCKED') {
    const reason = t.runStateReason?.trim() || null
    return words('failed', 'needs', {
      text: reason ? `${TASK_STATE_WORDS.failed} · ${shortReason(reason)}` : TASK_STATE_WORDS.failed,
      fullReason: reason ? plainReason(reason) : null,
      nextStep: 'runAgain',
    })
  }
  if (t.runState === 'RUN_ACTIVE') {
    const since = t.workingSince ? ` · ${durationText(now.getTime() - new Date(t.workingSince).getTime())}` : ''
    return words('running', 'live', { text: `${TASK_STATE_WORDS.running}${since}` })
  }
  if (t.runState === 'RUN_QUEUED') return words('waiting', 'muted')
  if (t.latestRunCompleted) return words('finished', 'muted')
  return words('notStarted', 'muted')
}
