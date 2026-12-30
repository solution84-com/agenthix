/**
 * A request answered or replaced is cleared where that happens (`taskNotices.ts`, `handled.ts`). This is the check behind
 * it, made each time the notifications are read, and it writes nothing: one whose clearing was missed is still never
 * shown as waiting. A tool request waits only while its task is blocked (unless a message into the task's session started
 * the run that asked, which leaves the task as it was) and the newest run of its session is pending
 * approval on the site; a "needs you" notice only while its task is blocked or failed, or its start was not made; a
 * conversation's approval only while its work waits for one. A site that cannot be asked leaves the request as it is: it
 * is never put away on a guess.
 *
 * What it costs: two reads of hq's database, and one question to a site for each open tool request whose task is still
 * blocked, all asked at once. Someone with no request waiting asks no site.
 */
import { prisma } from 'wasp/server'
import * as dispatchService from '../agents/dispatchService'
import * as siteRuntimeStore from '../sessions/siteRuntimeStore'
import { CONVERSATION_NOTIFICATION_TYPES, TASK_NOTIFICATION_TYPES, latestPerTask, taskKeyOf } from './notificationKinds'
import { NOTICE_FACTS, taskNoticeIsOver, tasksByKey } from './taskNotices'

type Open = { id: string; type: string; actionUrl: string | null; subjectKey: string | null; operationId: string | null }

export async function staleRequestIds(open: Open[]): Promise<string[]> {
  const [ofTasks, ofConversations] = await Promise.all([
    staleTaskNotices(open.filter(n => (TASK_NOTIFICATION_TYPES as readonly string[]).includes(n.type))),
    staleApprovals(open.filter(n => n.type === CONVERSATION_NOTIFICATION_TYPES.approval)),
  ])
  return [...ofTasks, ...ofConversations]
}

/** What still needs the person, of their open notifications given newest first: one per task, and none that was answered. */
export async function stillWaiting<T extends Open>(open: T[]): Promise<T[]> {
  const { kept } = latestPerTask(open)
  const stale = new Set(await staleRequestIds(kept))
  return kept.filter(n => !stale.has(n.id))
}

async function staleTaskNotices(open: Open[]): Promise<string[]> {
  const keys = [...new Set(open.map(n => taskKeyOf(n.actionUrl)).filter((k): k is string => !!k))]
  const tasks = await tasksByKey(keys, { ...NOTICE_FACTS, session: true })
  const stale = await Promise.all(open.map(async (n) => {
    const key = taskKeyOf(n.actionUrl)
    if (!key) return false
    // A task deleted since: nothing can answer its request, and a missing row is certain, unlike an unreachable site.
    const task = tasks.get(key) ?? null
    return taskNoticeIsOver(n, task) || (n.type === 'tool_approval' && (await requestAnswered(task!.session!)))
  }))
  return open.filter((_, i) => stale[i]).map(n => n.id)
}

async function staleApprovals(open: Open[]): Promise<string[]> {
  const named = open.filter(n => n.operationId !== null)
  if (named.length === 0) return []
  const waiting = await prisma.operation.findMany({
    where: { id: { in: named.map(n => n.operationId!) }, state: 'WAITING_FOR_APPROVAL' }, select: { id: true },
  })
  const ids = new Set(waiting.map(o => o.id))
  return named.filter(n => !ids.has(n.operationId!)).map(n => n.id)
}

async function requestAnswered(session: Parameters<typeof dispatchService.resolveSiteIdForSession>[0] & { id: string }): Promise<boolean> {
  try {
    const siteId = await dispatchService.resolveSiteIdForSession(session)
    // Only the newest run's request can still wait: anything newer replaced an older one.
    const [newest] = await siteRuntimeStore.listRuns(siteId, { sessionId: session.id, limit: 1 })
    return newest?.manifestStatus !== 'PENDING_APPROVAL'
  } catch {
    return false
  }
}
