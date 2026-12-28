/** Who worked on a task, on its page (Home and Questions spec, O5): whoever ran or changed it. Owning it, or being its agent, alone doesn't count. */
import { HttpError, prisma } from 'wasp/server'
import { peopleByIds } from '../../server/identity/people'
import { personWords } from '../personWords'
import { requireTaskReader } from '../taskAccess'

type Ctx = { user?: { id: string } | null }

/** What an entry must be for whoever wrote it to have worked on the task: not making it, nor saying whose it is. */
const NOT_WORK = ['CREATED', 'ASSIGNED', 'OWNER_CHANGED', 'ARCHIVED', 'UNARCHIVED'] as const

/** Their names, in the order they came to it; none to someone who doesn't see the project's work. */
export const getTaskWorkedOnBy = async ({ taskId }: { taskId: string }, context: Ctx): Promise<string[]> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  if (typeof taskId !== 'string' || !taskId) return []
  const me = context.user.id
  const { seesWork } = await requireTaskReader(taskId, me)
  if (!seesWork) return []
  const acted = await prisma.taskActivity.findMany({
    where: { taskId, kind: { notIn: [...NOT_WORK] }, OR: [{ userId: { not: null } }, { agentId: { not: null } }] },
    distinct: ['userId', 'viaConnection', 'agentId'], orderBy: { createdAt: 'asc' }, select: { userId: true, viaConnection: true, agentId: true },
  })
  const [people, agents] = await Promise.all([
    peopleByIds(acted.map(a => a.userId).filter(id => id !== null)),
    prisma.agent.findMany({ where: { id: { in: acted.map(a => a.agentId).filter(id => id !== null) } }, select: { id: true, name: true } }),
  ])
  const personName = new Map([...people].map(([id, p]) => [id, p.name])), agentName = new Map(agents.map(a => [a.id, a.name]))
  // Two with the same name are two.
  const names = new Map(acted.map(a => [`${a.agentId}|${a.agentId ? '' : `${a.userId}|${a.viaConnection}`}`,
    a.agentId ? agentName.get(a.agentId) ?? 'A removed agent' : personWords({ userId: a.userId!, viaConnection: a.viaConnection }, me, personName)]))
  return [...names.values()]
}
