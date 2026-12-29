/**
 * A person's browser and an app that runs in a Computer (spec, Computers 7): over the relay's line and on the ticket that
 * every live app is opened with (server/livePreviews/apps/appServe.ts, which has checked that hq signed it). What an
 * app is, and who may open it, hq decided; this holds that decision for as long as the ticket lives.
 */
import { randomBytes } from 'node:crypto'
import { appRefusalHead, computerOfHolder, LIVE_PREVIEW_TICKET_LIFE_MS, type AppRequestHead, type AppTicketClaims, type ComputerOpenAppResult } from '@agenthix/core'
import type { ContentStream } from '../server/hq/content/contentStream'
import { endWith, proxyHttp, proxySocket } from '../server/livePreviews/apps/appProxy'
import { carries, type Carries } from './carries'

type App = { computerId: string; appId: string; port: number; person: string }
const MOST = 2_000

const tickets = new Map<string, App & { until: number }>()
const entered = new Map<string, App & { until: number }>()

function keep<T extends { until: number }>(map: Map<string, T>, key: string, value: T): void {
  for (const [k, v] of map) if (v.until <= Date.now()) map.delete(k)
  while (map.size >= MOST) map.delete(map.keys().next().value as string)
  map.set(key, value)
}

/** For hq, once it has decided. Tried first, so that a person is told in hq rather than on an empty page. */
export async function letIn(app: App, by: Pick<Carries, 'connect'> = carries): Promise<ComputerOpenAppResult> {
  try {
    (await by.connect(app.computerId, app.port)).destroy()
  } catch {
    return { refused: 'not-answering' }
  }
  const ticket = randomBytes(32).toString('base64url')
  keep(tickets, ticket, { ...app, until: Date.now() + LIVE_PREVIEW_TICKET_LIFE_MS })
  return { ticket }
}

/** The app these claims were signed for: the site's own ticket in them is taken once, by their first request. */
function appFor(claims: AppTicketClaims): App | null {
  const same = (app: App | undefined) => (app && app.computerId === computerOfHolder(claims.livePreviewId) && app.appId === claims.appId && app.person === claims.person ? app : null)
  const known = entered.get(claims.jti)
  if (known) return known.until > Date.now() ? same(known) : null
  const its = tickets.get(claims.siteTicket)
  tickets.delete(claims.siteTicket)
  const app = its && its.until > Date.now() ? same(its) : null
  if (app) keep(entered, claims.jti, { ...app, until: claims.exp * 1000 })
  return app
}

export async function serveComputerApp(stream: ContentStream, request: AppRequestHead, claims: AppTicketClaims, by: Pick<Carries, 'connect'> = carries): Promise<void> {
  const app = appFor(claims)
  if (!app) return endWith(stream, appRefusalHead('ticket-invalid'))
  const gone = new AbortController()
  stream.once('close', () => gone.abort())
  const socket = await by.connect(app.computerId, app.port, gone.signal).catch(() => null)
  if (!socket) return endWith(stream, appRefusalHead('app-unreachable'))
  socket.on('error', () => {})
  if (gone.signal.aborted) return void socket.destroy()
  const target = { port: app.port, connect: () => socket }
  await (request.websocket ? proxySocket(stream, request, target) : proxyHttp(stream, request, target))
  socket.destroy()
}
