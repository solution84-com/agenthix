/** A question as people read and settle it: its card, the questions of a task, and answer, dismiss and take back (Q3). */
import { HttpError, prisma } from 'wasp/server'
import type { QuestionState } from '@prisma/client'
import { OPEN_PROJECT, refuseWhenClosed } from '../projects/closedProject'
import { usernames } from '../projects/onBehalfOfOperations'
import { personWords } from '../projects/personWords'
import { taskActionUrl } from '../notifications/notificationKinds'
import { QUESTION_SELECT, requireOwnQuestion, requireQuestion, seenBy, type QuestionRow } from './access'
import { labelsOf, parseAnswer, SETTLED_MAX, SETTLED_PAGE, type QuestionOption } from './questionArgs'
import { reopenQuestion, settleQuestion } from './settle'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export type QuestionView = {
  id: string
  title: string
  why: string
  options: QuestionOption[]
  /** The person may choose more than one of them. */
  several: boolean
  recommendedIds: string[]
  estimateMinutes: number | null
  /** A day, as 2027-01-31. */
  neededBy: string | null
  holdsUpWork: boolean
  /** About how much work waits for the answer. */
  heldUpMinutes: number | null
  /** Where it was asked, a web address: only for the person whose agent asked, since nobody else can open it (Q4). */
  askedAt: string | null
  askedBy: string
  project: { key: string; name: string }
  task: { key: string; title: string; url: string } | null
  forMe: boolean
  forName: string
  state: QuestionState
  /** `options`: the words of those chosen. */
  answer: { optionIds: string[]; options: string[]; text: string | null } | null
  /** Why the agent withdrew it, where it did and said so. */
  withdrawnReason: string | null
  /** Its project is closed: it is kept as it is, and nothing is answered or taken back until the project is reopened. */
  closed: boolean
  settledAt: string | null
  /** The person it is for can still take the answer or the dismissal back. */
  mayUndo: boolean
  createdAt: string
}

export async function viewsOf(rows: readonly QuestionRow[], me: string): Promise<QuestionView[]> {
  const names = await usernames([...new Set(rows.flatMap(r => [r.forUserId, ...(r.askedByUserId ? [r.askedByUserId] : [])]))])
  return rows.map(r => {
    const options = r.options as unknown as QuestionOption[]
    const taskKey = r.task ? `${r.project.key}-${r.task.number}` : null
    const answered = r.state === 'ANSWERED' || r.state === 'CLOSED'
    const forMe = r.forUserId === me
    return {
      id: r.id, title: r.title, why: r.why, options, several: r.several, recommendedIds: r.recommendedIds, estimateMinutes: r.estimateMinutes,
      neededBy: r.neededBy?.toISOString().slice(0, 10) ?? null, holdsUpWork: r.holdsUpWork, heldUpMinutes: r.heldUpMinutes, askedAt: r.askedByUserId === me ? r.askedAt : null,
      askedBy: r.askedByAgentId ? r.viaConnection : personWords({ userId: r.askedByUserId, viaConnection: r.viaConnection }, me, names),
      project: { key: r.project.key, name: r.project.name }, closed: r.project.closedAt !== null, task: taskKey ? { key: taskKey, title: r.task!.title, url: taskActionUrl(taskKey) } : null,
      forMe, forName: names.get(r.forUserId) ?? 'A removed person', state: r.state,
      answer: answered ? { optionIds: r.answerOptionIds, options: labelsOf(options, r.answerOptionIds), text: r.answerText } : null,
      withdrawnReason: r.withdrawnReason,
      settledAt: r.settledAt?.toISOString() ?? null,
      mayUndo: forMe && r.project.closedAt === null && ((r.state === 'DISMISSED' && r.askedByAgentId === null) || (r.state === 'DISMISSED' || r.state === 'ANSWERED' || r.state === 'NOT_THEIRS') && r.readBackAt === null),
      createdAt: r.createdAt.toISOString(),
    }
  })
}

/** A question the person may settle now: theirs, in a project that is open. */
async function mineToSettle(id: unknown, me: string, what: string): Promise<QuestionRow> {
  const row = await requireOwnQuestion(id, me)
  await refuseWhenClosed(row.projectId, what)
  return row
}

const viewOf = async (id: string, me: string) => (await viewsOf([await requireQuestion(id, me)], me))[0]!

export const getQuestion = async (args: { questionId: string }, context: Ctx): Promise<QuestionView> =>
  viewOf(args?.questionId, userOf(context))

/** The person's own that still wait, over all their open projects. */
export const getMyQuestions = async (_args: void, context: Ctx): Promise<QuestionView[]> => {
  const me = userOf(context)
  const rows = await prisma.question.findMany({
    where: { AND: [{ forUserId: me, state: 'OPEN', project: OPEN_PROJECT }, seenBy(me)] }, orderBy: { createdAt: 'asc' }, select: QUESTION_SELECT,
  })
  return viewsOf(rows, me)
}

/**
 * A project's questions the person may see (N3, N7): those still open, their own first, or those answered or withdrawn,
 * the last first. None is no refusal, so to someone it says nothing to, it says nothing; a closed project asks nobody.
 */
export const getProjectQuestions = async (args: { projectId: string; answered?: boolean; shown?: number }, context: Ctx): Promise<{ questions: QuestionView[]; answered: number; withdrawn: number }> => {
  const me = userOf(context)
  if (typeof args?.projectId !== 'string') throw new HttpError(400, 'Name the project')
  const inState = (...states: QuestionState[]) => ({ AND: [{ projectId: args.projectId, state: { in: states } }, seenBy(me)] })
  const [rows, answered, withdrawn] = await Promise.all([
    args.answered
      ? prisma.question.findMany({ where: inState('ANSWERED', 'CLOSED', 'WITHDRAWN'), orderBy: { settledAt: 'desc' }, take: Math.min(Math.max(Math.trunc(Number(args.shown)) || SETTLED_PAGE, 1), SETTLED_MAX), select: QUESTION_SELECT })
      : prisma.question.findMany({ where: { AND: [{ projectId: args.projectId, state: 'OPEN', project: OPEN_PROJECT }, seenBy(me)] }, orderBy: { createdAt: 'asc' }, select: QUESTION_SELECT }),
    prisma.question.count({ where: inState('ANSWERED', 'CLOSED') }),
    prisma.question.count({ where: inState('WITHDRAWN') }),
  ])
  return { questions: await viewsOf(args.answered ? rows : [...rows.filter(r => r.forUserId === me), ...rows.filter(r => r.forUserId !== me)], me), answered, withdrawn }
}

/** A task's questions the person may see, those still open first, then the last settled. None is no refusal: the task page asks. */
export const getTaskQuestions = async (args: { taskId: string }, context: Ctx): Promise<QuestionView[]> => {
  const me = userOf(context)
  if (typeof args?.taskId !== 'string') throw new HttpError(400, 'Name the task')
  const rows = await prisma.question.findMany({
    where: { AND: [{ taskId: args.taskId }, seenBy(me)] }, orderBy: [{ createdAt: 'desc' }], take: 50, select: QUESTION_SELECT,
  })
  return viewsOf([...rows.filter(r => r.state === 'OPEN'), ...rows.filter(r => r.state !== 'OPEN')], me)
}

export const answerQuestion = async (args: { questionId: string; optionIds?: string[]; text?: string | null }, context: Ctx): Promise<QuestionView> => {
  const me = userOf(context)
  const row = await mineToSettle(args?.questionId, me, 'An answer')
  const answer = parseAnswer(args, { options: row.options as unknown as QuestionOption[], several: row.several })
  if ('refusal' in answer) throw new HttpError(400, answer.refusal)
  await settleQuestion(row.id, 'ANSWERED', answer)
  return viewOf(row.id, me)
}

export const dismissQuestion = async (args: { questionId: string }, context: Ctx): Promise<QuestionView> => {
  const me = userOf(context)
  const row = await mineToSettle(args?.questionId, me, 'Dismissing a question')
  await settleQuestion(row.id, 'DISMISSED', null)
  return viewOf(row.id, me)
}

/** "Not me" (Q13): back to the agent that asked, which can ask whoever it should be. */
export const questionNotForMe = async (args: { questionId: string }, context: Ctx): Promise<QuestionView> => {
  const me = userOf(context)
  const row = await mineToSettle(args?.questionId, me, 'Sending a question back')
  await settleQuestion(row.id, 'NOT_THEIRS', null)
  return viewOf(row.id, me)
}

/** Takes back an answer, a dismissal or a "Not me": the question waits again. */
export const reopenMyQuestion = async (args: { questionId: string }, context: Ctx): Promise<QuestionView> => {
  const me = userOf(context)
  await reopenQuestion(await mineToSettle(args?.questionId, me, 'Undo'))
  return viewOf(args.questionId, me)
}
