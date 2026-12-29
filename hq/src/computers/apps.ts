/**
 * Apps that run in a Computer, opened in a person's own browser (spec, Computers 7): offered by the agent that runs one,
 * and entered as every live app is (relays/appEntry.ts), with a ticket hq signs for one person and one app.
 */
import { HttpError, prisma } from 'wasp/server'
import { appHolder, COMPUTER_METHODS, isAppPort, newAppId, type PreviewComputerAppResult } from '@agenthix/core'
import { ControlPlaneError } from '../server/controlplane/types'
import { NOTHING_CHANGED } from '../projects/membership'
import { appAddress, appTickets, entryForm, livePreviewsHaveAnAddress, siteAndRelay, type AppEntryForm } from '../relays'
import { siteChannelRegistry } from '../sites/channel'
import { getSiteClientUrl } from '../server/siteConfig'
import { computerOf, usedNow, workOf, type User } from './uses'

export const NO_ADDRESS = 'Previews need a web address of their own, which this HQ does not have yet. A fleet admin gives it one in the Fleet Console, on HQ\'s relay.'
const ANSWER_MS = 20_000

/** By the calling run, for the app it has running. One port has one app: offered again, it is the same address. */
export async function offerApp(at: User & { projectId: string }, said: string): Promise<PreviewComputerAppResult> {
  const port = Number(said)
  if (!isAppPort(port)) throw new ControlPlaneError('invalid', 'port is the number the app answers on, such as 3000. Nothing was changed.')
  const computer = await computerOf(at, at.projectId)
  if (!computer || computer.projectId !== at.projectId) throw new ControlPlaneError('invalid', 'You have no Computer. Call start_computer first, and start the app on it. Nothing was changed.')
  if (computer.state !== 'RUNNING') throw new ControlPlaneError('invalid', 'Your Computer is not running yet, so no app is running on it. Nothing was changed.')
  if (!livePreviewsHaveAnAddress()) throw new ControlPlaneError('invalid', `${NO_ADDRESS} Nothing was changed.`)
  await usedNow(computer, at)
  const [{ name, branch }, project] = await Promise.all([workOf(at.sessionId, at.projectId, at.agentId), prisma.project.findUniqueOrThrow({ where: { id: at.projectId }, select: { key: true } })])
  const its = { folder: name, branch, sessionId: at.sessionId }
  await prisma.computerApp.upsert({ where: { computerId_port: { computerId: computer.id, port } }, create: { id: newAppId(), computerId: computer.id, port, ...its }, update: its })
  return {
    page: `${getSiteClientUrl()}/projects/${encodeURIComponent(project.key)}?tool=computers`,
    note: `People can open it now with Open preview, in this conversation and on the project's Computers page. It works while the app answers on port ${port} and the Computer runs.`,
  }
}

export async function openApp(appId: string, me: string): Promise<AppEntryForm> {
  const app = await prisma.computerApp.findUnique({ where: { id: appId }, include: { computer: true } })
  if (!app) throw new HttpError(404, `This preview is not there any more. ${NOTHING_CHANGED}`)
  const { computer, port } = app
  if (computer.state !== 'RUNNING') throw new HttpError(409, `The Computer this app ran on has been released. Ask the agent to start the app again. ${NOTHING_CHANGED}`)
  const origin = appAddress(appId)
  if (!origin) throw new HttpError(409, `${NO_ADDRESS} ${NOTHING_CHANGED}`)
  const site = await siteAndRelay(computer.executionSiteId)
  if (!site?.relayId || !site.relayConnected) throw new HttpError(503, `The relay that carries this app isn't connected. Try again in a minute. ${NOTHING_CHANGED}`)
  const answer = await siteChannelRegistry.request(site.siteId, COMPUTER_METHODS.openApp, { computerId: computer.id, appId, port, personId: me }, ANSWER_MS).catch(() => null)
  if (!answer) throw new HttpError(503, `${site.label} did not answer. Try again in a moment. ${NOTHING_CHANGED}`)
  if ('refused' in answer) throw new HttpError(409, `Nothing answers on port ${port} of the Computer. The app may have stopped, or be starting; ask the agent to look. ${NOTHING_CHANGED}`)
  // Someone looks at it, so it is in use.
  await prisma.computer.updateMany({ where: { id: computer.id, state: 'RUNNING' }, data: { lastUsedAt: new Date() } })
  const ticket = await appTickets.issue({
    site: site.siteId, relay: site.relayId, person: me, livePreviewId: appHolder(computer.id), workspaceId: computer.projectId,
    appId, entry: 'tab', cookie: 'tab', siteTicket: answer.ticket,
  })
  return entryForm(origin, ticket, 'tab')
}
