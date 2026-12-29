/** Answers a request here, or has the process answer whose machine keeps the files it is about (routing.ts, homes.ts). */
import { prisma } from '#db'
import { FILES_SERVE_METHOD, LOCATION_FILE_METHODS, RUNTIME_METHODS } from '@agenthix/core'
import type { ChannelMethod } from '../hq/channelMethods'
import type { ContentHandler } from '../hq/content/contentMethods'
import { currentSwitches } from '../features/siteFeatures'
import { sessionSelectorWhere } from '../runtime/sessionRows'
import { homeLinks, type HomeLinks } from './homeLinks'
import { awayHomeOf, awayMachinesInUse } from './homes'
import { forgetHome, placed } from './placing'
import { endMove, EVERY_PROJECT, whileKept } from './moveLock'
import { ROUTES, STREAM_ROUTES, type Route } from './routing'

type Params = Record<string, unknown>
const asParams = (params: unknown): Params | null => (params !== null && typeof params === 'object' && !Array.isArray(params) ? params as Params : null)
const routeOf = <R>(routes: Readonly<Record<string, R>>, method: string): R | 'here' => (Object.hasOwn(routes, method) ? routes[method]! : 'here')

/** `work` with the machine it is for, which stays that one until it is done. */
async function onItsMachine<T>(method: string, route: Route, params: Params, work: (machine: string | null) => Promise<T>): Promise<T> {
  if (typeof route === 'string') return work(null)
  const owner = await route.owner(params)
  return whileKept(owner?.ownerType === 'project' ? owner.ownerId : null, method, async () => work(await (route.makes ? placed(owner) : awayHomeOf(owner))))
}

export async function answerFor(method: string, params: unknown, here: ChannelMethod): Promise<unknown> {
  const links = homeLinks()
  const read = asParams(params)
  if (!links || !read) return here(params)
  const route = routeOf(ROUTES, method)
  // It ends containers and touches no file, so a locked project keeps nobody from it.
  if (method === RUNTIME_METHODS.agentStop) return everywhere(links, method, params, here)
  if (route === 'everywhere') return whileKept(EVERY_PROJECT, method, () => everywhere(links, method, params, here))
  if (route === 'conversations') return whileKept(EVERY_PROJECT, method, () => conversations(links, method, read, here))
  const deleted = method === LOCATION_FILE_METHODS.removeLocation && read.wholeOwner === true ? projectOf(read) : null
  if (deleted) endMove(deleted)
  return onItsMachine(method, route, read, async (machine) => {
    const answer = machine ? await links.request(machine, method, params, currentSwitches()) : await here(params)
    if (deleted) await forgetHome(deleted, true)
    return answer
  })
}

/** Refused when a machine did not answer, after all the others have: hq asks again, and each does it twice without harm. */
async function everywhere(links: HomeLinks, method: string, params: unknown, here: ChannelMethod): Promise<unknown> {
  const machines = new Set([...awayMachinesInUse(), ...links.machines()])
  const [ours, ...theirs] = await Promise.allSettled([here(params), ...[...machines].map(m => links.request(m, method, params, currentSwitches()))])
  for (const done of [ours, ...theirs]) if (done.status === 'rejected') throw done.reason
  return (ours as PromiseFulfilledResult<unknown>).value
}

const isText = (v: unknown) => v === undefined || typeof v === 'string'

async function conversations(links: HomeLinks, method: string, params: Params, here: ChannelMethod): Promise<unknown> {
  const { userId, taskId, agentId, ids } = params
  const selects = [userId, taskId, agentId, ids].some(v => v !== undefined) && [userId, taskId, agentId].every(isText)
    && (ids === undefined || (Array.isArray(ids) && ids.every(id => typeof id === 'string')))
  // What does not read is refused by the method itself.
  if (!selects || !awayMachinesInUse().length) return here(params)
  const found = await prisma.agentSession.findMany({ where: sessionSelectorWhere(params), select: { id: true, primaryOwnerType: true, primaryOwnerId: true } })
  const by = new Map<string, string[]>()
  for (const { id, primaryOwnerType: ownerType, primaryOwnerId: ownerId } of found) {
    const machine = ownerType && ownerId ? awayHomeOf({ ownerType, ownerId }) : null
    if (machine) by.set(machine, [...(by.get(machine) ?? []), id])
  }
  let deleted = 0
  for (const [machine, its] of by) deleted += ((await links.request(machine, method, { ids: its }, currentSwitches())) as { deleted: number }).deleted
  // Those left are this process's own.
  return { deleted: deleted + ((await here(params)) as { deleted: number }).deleted }
}

function projectOf({ loc }: Params): string | null {
  const { ownerType, ownerId } = (loc ?? {}) as { ownerType?: unknown; ownerId?: unknown }
  return ownerType === 'project' && typeof ownerId === 'string' ? ownerId : null
}

/** The same for a stream. `relayId`: of the line it came on, which the process that serves a file must be told. */
export function streamFor(method: string, here: ContentHandler, relayId?: string): ContentHandler {
  return async (stream, params) => {
    const links = homeLinks()
    const read = asParams(params)
    if (!links || !read) return here(stream, params)
    return onItsMachine(method, routeOf(STREAM_ROUTES, method), read, machine => (machine
      ? links.serve(machine, method, stream, method === FILES_SERVE_METHOD ? { relayId, params } : params)
      : here(stream, params)))
  }
}
