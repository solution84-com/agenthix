/**
 * Whom hq tells about a Computer: the person it was asked for, ten minutes before it is released for being unused; and,
 * with the project's admins, when it can't save its work; and whose agent waited for it, once it runs. Each goes by itself once it is no longer so.
 */
import { prisma } from 'wasp/server'
import { COMPUTER_NOTIFICATION_TYPES, OPEN_STATUSES } from '../notifications/notificationKinds'
import { clearPersistentNotification, raisePersistentNotification } from '../notifications/persistent'
import { projectAdmins } from '../projects/membership'
import { isActivePerson } from '../server/identity/people'
import { resumeThoseWaiting } from './resume'
import { computerSettings, TOLD_BEFORE_MS } from './settings'

const { releasedSoon, notSaved, ready } = COMPUTER_NOTIFICATION_TYPES
const TYPES = [releasedSoon, notSaved, ready]

export async function tellOfComputers(): Promise<void> {
  const { idleMinutes } = await computerSettings()
  const unusedSince = new Date(Date.now() - idleMinutes * 60_000 + TOLD_BEFORE_MS)
  const rows = await prisma.computer.findMany({
    where: { OR: [{ state: 'RUNNING', lastUsedAt: { lt: unusedSince } }, { state: 'ENDING', endAnyway: false, savedAt: null, saveProblem: { not: null } }] },
    include: { project: { select: { key: true, name: true } } },
  })
  const about = new Set((await resumeThoseWaiting()).map(use => `${ready} ${use}`))
  for (const c of rows) {
    const { key, name } = c.project
    const type = c.state === 'RUNNING' ? releasedSoon : notSaved
    about.add(`${type} ${c.id}`)
    const asker = (await isActivePerson(c.askedForUserId)) ? [c.askedForUserId] : []
    const open = { subjectKey: c.id, actionLabel: 'Open', actionUrl: `/projects/${encodeURIComponent(key)}?tool=computers` }
    if (type === releasedSoon) {
      await raisePersistentNotification(asker, {
        ...open, type, dismissible: true, title: `${name}'s Computer is about to be released`, body: 'Nobody is using it. Its work is pushed first. Keep it if you still need it.',
      })
    } else {
      await raisePersistentNotification([...asker, ...await projectAdmins(c.projectId)], {
        ...open, type, title: `${name}'s Computer couldn't save its work`, body: `${c.saveProblem} It is kept, and tries again. An admin of the project may release it without its work.`,
      })
    }
  }
  const told = await prisma.notification.findMany({
    where: { type: { in: TYPES }, status: { in: [...OPEN_STATUSES] }, subjectKey: { not: null } }, select: { type: true, subjectKey: true }, distinct: ['type', 'subjectKey'],
  })
  for (const n of told) if (!about.has(`${n.type} ${n.subjectKey}`)) await clearPersistentNotification(n.type, n.subjectKey!)
}
