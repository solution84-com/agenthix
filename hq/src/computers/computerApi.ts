/**
 * What a site asks for one of its Computers (core's `HQ_COMPUTER_PATH`): letting it in, with its environment, and each clone, fetch and push
 * of its project's repositories. Decided from the rows as they are now, so one that has ended is let nothing more.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { prisma } from 'wasp/server'
import type { ComputerApi } from 'wasp/server/api'
import type { ComputerAllowed, ComputerAsk, ComputerEntered } from '@agenthix/core'
import { environmentForComputer } from '../secrets/store'
import { ON_SITE } from './line'
import { authenticateSite } from '../sites/registrationService'

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const HASH = /^[0-9a-f]{64}$/

type Answer = { ok: true; answer: ComputerEntered | ComputerAllowed } | { ok: false; why: string }
/** One answer for one that is unknown, ended or another's: it learns nothing of which. */
const NOT_LET_IN: Answer = { ok: false, why: 'This Computer is not known to Agenthix, or was released.' }

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200

export function readAsk(body: unknown): ComputerAsk | null {
  const b = body as Partial<Record<'computerId' | 'ask' | 'ticket' | 'secretHash' | 'workspaceId', unknown>> | null
  if (!text(b?.computerId) || !text(b.secretHash) || !HASH.test(b.secretHash)) return null
  const { computerId, secretHash } = b
  if (b.ask === 'work') return { computerId, secretHash, ask: 'work' }
  if (b.ask === 'enter') return text(b.ticket) ? { computerId, secretHash, ask: 'enter', ticket: b.ticket } : null
  if (b.ask === 'fetch' || b.ask === 'push') return text(b.workspaceId) ? { computerId, secretHash, ask: b.ask, workspaceId: b.workspaceId } : null
  return null
}

export async function answerComputer(executionSiteId: string, ask: ComputerAsk): Promise<Answer> {
  const row = await prisma.computer.findFirst({
    where: { id: ask.computerId, executionSiteId, state: { in: ON_SITE } }, include: { project: { select: { id: true, name: true, closedAt: true } } },
  })
  if (!row || (row.state === 'ENDING' && ask.ask === 'enter')) return NOT_LET_IN
  if (ask.ask === 'enter') {
    const { count } = await prisma.computer.updateMany({
      where: { id: row.id, state: { in: ['STARTING', 'RUNNING'] }, ticketHash: sha256(ask.ticket), secretHash: null }, data: { ticketHash: null, secretHash: ask.secretHash },
    })
    // The answer to its first try may never have arrived: it asks again with the same secret.
    if (!count && !(row.secretHash && same(row.secretHash, ask.secretHash))) return NOT_LET_IN
    // Chosen when it was asked for, and decided now: one turned off meanwhile is given to nobody.
    const at = new Date()
    const environment = row.environment === null ? null : await environmentForComputer(row.projectId, row.environment, row.askedForUserId)
    // Once it was given one it may still hold it, whatever a later try is answered: the first is what is remembered.
    if (!row.environmentAt) await prisma.computer.update({ where: { id: row.id }, data: { environment: environment?.name ?? null, environmentAt: environment ? at : null } })
    return { ok: true, answer: { projectId: row.project.id, projectName: row.project.name, environment } }
  }
  if (!row.secretHash || !same(row.secretHash, ask.secretHash)) return NOT_LET_IN
  if (ask.ask === 'work') return { ok: true, answer: { projectId: row.projectId, kept: [] } }
  // What it saves as it ends is taken all the same: that is the last of it.
  if (ask.ask === 'push' && row.project.closedAt && row.state !== 'ENDING') return { ok: false, why: 'This project is closed, so nothing can be pushed to it.' }
  // Those a Computer pushed may be pushed to again.
  const kept = ask.ask === 'fetch' ? [] : await prisma.workspaceBranch.findMany({
    where: { workspaceId: ask.workspaceId, ownerType: 'project', ownerId: row.projectId, deletedAt: null, fromComputer: false }, select: { name: true },
  })
  await prisma.computer.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
  return { ok: true, answer: { projectId: row.projectId, kept: kept.map(b => b.name) } }
}

export const computerHandler: ComputerApi = async (req, res) => {
  const [auth, siteId] = [req.headers.authorization, req.headers['x-site-id']]
  const site = auth?.startsWith('Bearer ') && typeof siteId === 'string' && siteId ? await authenticateSite(siteId, auth.slice('Bearer '.length)) : null
  if (!site) { res.status(401).json({ error: 'unauthorized' }); return }
  const ask = readAsk(req.body)
  if (!ask) { res.status(400).json({ error: 'That is not something a Computer asks.' }); return }
  const answer = await answerComputer(site.id, ask)
  if (answer.ok) res.json(answer.answer)
  else res.status(403).json({ error: answer.why })
}
