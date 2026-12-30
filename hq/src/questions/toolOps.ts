/**
 * The tools an agent outside Agenthix asks its person with (Q9), through a connection with Change tasks. It asks as
 * its person: about a project they work in, within the connection's projects. Its own questions are those its person's
 * connections asked; the sessions that share a connection share them (W6).
 * An Agenthix agent has the first and the third while it runs a task (runToolOps.ts).
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { requireProjectEntitlement } from '../server/controlplane/authorize'
import { asControlPlane } from '../server/controlplane/asControlPlane'
import { ControlPlaneError, type CallerContext, type ConnectionGrant } from '../server/controlplane/types'
import { wordsAbout } from '../workingWithYou/store'
import { QUESTION_SELECT, type QuestionRow } from './access'
import { raiseQuestionNotice } from './notice'
import { personIn } from './personIn'
import { labelsOf, parseAnswer, parseQuestion, type AskArgs, type QuestionOption } from './questionArgs'
import { askInRun, readAnswersInRun } from './runToolOps'
import { settleQuestion, withdrawQuestion } from './settle'

export const CHECK_AGAIN = 'Before you act on an answer, check that things are still as they were when you asked.'
export const RECORD_IT = 'If this decided something people would look up in three months, record it with record_event.'

function connectionOf(ctx: CallerContext, tool: string): ConnectionGrant {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', `${tool} is used through a person's own connection only`)
  return ctx.connection
}

const asked = (grant: ConnectionGrant): Prisma.QuestionWhereInput => ({
  askedByUserId: grant.userId, connectionId: grant.connectionId, ...(grant.projectIds ? { projectId: { in: [...grant.projectIds] } } : {}),
})

const optionsOf = (q: QuestionRow) => q.options as unknown as QuestionOption[]

const forTool = (q: QuestionRow) => ({
  id: q.id, project: q.project.key, ...(q.task ? { task: `${q.project.key}-${q.task.number}` } : {}),
  question: q.title, state: q.state.toLowerCase(), askedAt: q.createdAt,
  ...(q.neededBy ? { neededBy: q.neededBy.toISOString().slice(0, 10) } : {}), holdsUpWork: q.holdsUpWork,
  ...(q.heldUpMinutes ? { heldUpMinutes: q.heldUpMinutes } : {}),
  ...(q.withdrawnReason ? { withdrawnReason: q.withdrawnReason } : {}),
})

export const ASK_THEM = "It isn't for them to answer: they said so, or they no longer see this project. If you know who can, ask them with ask_question and forPerson; otherwise ask the person you work for."

const answerOf = (q: QuestionRow) => ({
  ...(q.state === 'NOT_THEIRS' ? { next: ASK_THEM } : {}),
  options: labelsOf(optionsOf(q), q.answerOptionIds), words: q.answerText, settledAt: q.settledAt,
})

async function placeOf(args: AskArgs): Promise<{ projectId: string; taskId: string | null }> {
  if (!args.taskId) {
    if (!args.projectId) throw new ControlPlaneError('invalid', 'Name the project, or the task it is about')
    return { projectId: args.projectId, taskId: null }
  }
  const task = await prisma.task.findUnique({ where: { id: args.taskId }, select: { id: true, projectId: true } })
  if (!task) throw new ControlPlaneError('not_found', 'There is no such task')
  if (args.projectId && args.projectId !== task.projectId) throw new ControlPlaneError('invalid', 'That task is in another project')
  return { projectId: task.projectId, taskId: task.id }
}

async function askQuestionOp(ctx: CallerContext, args: AskArgs & { runId?: string }) {
  if (ctx.kind === 'run') return askInRun(ctx, args)
  const grant = connectionOf(ctx, 'ask_question')
  const parsed = parseQuestion(args)
  if ('refusal' in parsed) throw new ControlPlaneError('invalid', `${parsed.refusal}. Nothing was asked.`)
  const { projectId, taskId } = await placeOf(args)
  await requireProjectEntitlement(ctx, projectId, 'ask_question', 'work')
  const forUserId = args.forPerson ? await personIn(projectId, args.forPerson) : grant.userId
  const { options, ...rest } = parsed
  const row = await prisma.question.create({
    data: {
      ...rest, options: options as unknown as Prisma.InputJsonValue, projectId, taskId, forUserId,
      askedByUserId: grant.userId, connectionId: grant.connectionId, viaConnection: grant.name,
    },
    select: QUESTION_SELECT,
  })
  await raiseQuestionNotice(row)
  return {
    ...forTool(row),
    next: forUserId === grant.userId
      ? 'They answer in Agenthix, or to you. If they answer you in chat, record it with close_question; if it needs no answer any more, take it back with withdraw_question. Otherwise look with read_answers.'
      : 'They answer in Agenthix: look with read_answers. If it needs no answer any more, take it back with withdraw_question.',
    workingWithThem: await wordsAbout(forUserId),
  }
}

async function listQuestionsOp(ctx: CallerContext, args: { projectId?: string; state?: 'open' | 'all' }) {
  const grant = connectionOf(ctx, 'list_questions')
  if (args.projectId) await requireProjectEntitlement(ctx, args.projectId, 'list_questions', 'read')
  const rows = await prisma.question.findMany({
    where: { AND: [asked(grant), args.projectId ? { projectId: args.projectId } : {}, args.state === 'all' ? {} : { state: 'OPEN' }] },
    orderBy: { createdAt: 'desc' }, take: 100, select: QUESTION_SELECT,
  })
  // With what was asked, so that an answer given in a chat can be recorded by its option's number.
  const whole = (q: QuestionRow) => ({
    ...forTool(q), why: q.why, options: optionsOf(q).map(({ label, detail }) => ({ label, ...(detail ? { detail } : {}) })),
    ...(q.several ? { several: true } : {}), ...(q.recommendedIds.length > 0 ? { recommended: q.recommendedIds.map(Number) } : {}),
  })
  return { questions: await readable(ctx, rows, 'list_questions').then(all => all.map(whole)) }
}

/** Their person may have lost a project since it was asked; what it holds goes with it. */
async function readable(ctx: CallerContext, rows: QuestionRow[], tool: string): Promise<QuestionRow[]> {
  const may = new Map<string, boolean>()
  for (const projectId of new Set(rows.map(r => r.projectId))) {
    may.set(projectId, await requireProjectEntitlement(ctx, projectId, tool, 'read').then(() => true, err => {
      if (err instanceof ControlPlaneError) return false
      throw err
    }))
  }
  return rows.filter(r => may.get(r.projectId))
}

async function readAnswersOp(ctx: CallerContext, args: { ids?: string[] }) {
  if (ctx.kind === 'run') return readAnswersInRun(ctx)
  const grant = connectionOf(ctx, 'read_answers')
  const wanted: Prisma.QuestionWhereInput = args.ids ? { id: { in: args.ids } } : { state: { not: 'OPEN' }, readBackAt: null }
  const rows = await readable(ctx, await prisma.question.findMany({
    where: { AND: [asked(grant), wanted] }, orderBy: { settledAt: 'asc' }, take: 100, select: QUESTION_SELECT,
  }), 'read_answers')
  // Marked first and read after, so an answer taken back in between is not handed on as given.
  await prisma.question.updateMany({ where: { id: { in: rows.map(r => r.id) }, state: { not: 'OPEN' }, readBackAt: null }, data: { readBackAt: new Date() } })
  const now = await prisma.question.findMany({ where: { id: { in: rows.map(r => r.id) } }, orderBy: { settledAt: 'asc' }, select: QUESTION_SELECT })
  const settled = now.filter(r => r.state !== 'OPEN')
  const open = await prisma.question.count({ where: { AND: [asked(grant), { state: 'OPEN' }] } })
  return {
    answers: settled.map(r => ({ ...forTool(r), ...answerOf(r) })),
    stillOpen: open,
    ...(settled.length > 0 ? { remember: settled.some(r => r.state === 'ANSWERED' || r.state === 'CLOSED') ? `${CHECK_AGAIN} ${RECORD_IT}` : CHECK_AGAIN } : {}),
  }
}

/** One this connection asked, in a project it may still work in. */
async function askedHere(ctx: CallerContext, grant: ConnectionGrant, id: string, tool: string): Promise<QuestionRow> {
  const row = await prisma.question.findFirst({ where: { AND: [asked(grant), { id }] }, select: QUESTION_SELECT })
  if (!row) throw new ControlPlaneError('not_found', 'This connection asked no such question')
  await requireProjectEntitlement(ctx, row.projectId, tool, 'work')
  return row
}

async function closeQuestionOp(ctx: CallerContext, args: { id: string; options?: number[]; answer?: string }) {
  const grant = connectionOf(ctx, 'close_question')
  const row = await askedHere(ctx, grant, args.id, 'close_question')
  if (row.forUserId !== grant.userId) {
    throw new ControlPlaneError('forbidden', 'This question is for someone else, and only they can answer it, in Agenthix. If it needs no answer any more, take it back with withdraw_question. Nothing was changed.')
  }
  // Words alone could have left a choice out by mistake, and a closed question can't be corrected.
  if (args.options === undefined && optionsOf(row).length > 0) {
    throw new ControlPlaneError('invalid', 'This question has options. Give what they chose as options, such as [1], or [] when they chose none and answered in their own words. Nothing was changed.')
  }
  const answer = parseAnswer({ optionIds: args.options?.map(String), text: args.answer }, { options: optionsOf(row), several: row.several })
  if ('refusal' in answer) throw new ControlPlaneError('invalid', `${answer.refusal}. Say what they answered. Nothing was changed.`)
  await asControlPlane(() => settleQuestion(row.id, 'CLOSED', answer, true))
  return { id: row.id, state: 'closed', remember: RECORD_IT }
}

async function withdrawQuestionOp(ctx: CallerContext, args: { id: string; reason?: string }) {
  const row = await askedHere(ctx, connectionOf(ctx, 'withdraw_question'), args.id, 'withdraw_question')
  await asControlPlane(() => withdrawQuestion(row.id, args.reason?.replace(/\s+/g, ' ').trim() || null)).catch(async (err: unknown) => {
    const answered = await prisma.question.count({ where: { id: row.id, state: 'ANSWERED' } })
    throw answered ? new ControlPlaneError('conflict', 'They have answered it, so it stands. Read the answer with read_answers. Nothing was changed.') : err
  })
  return { id: row.id, state: 'withdrawn' }
}

export const QUESTION_TOOL_OPERATIONS = {
  ask_question: askQuestionOp, list_questions: listQuestionsOp, read_answers: readAnswersOp, close_question: closeQuestionOp,
  withdraw_question: withdrawQuestionOp,
}
