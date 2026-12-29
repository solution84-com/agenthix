/** Computers on a Mac: what this Site asks the helper there, and whether one was set up. */
import fs from 'node:fs'
import path from 'node:path'
import type { Duplex } from 'node:stream'
import type { ComputerKept } from '@agenthix/core'
import type { FoundComputer } from '../computers'
import type { ComputerPlace } from '../place'
import type { Room } from '../room'
import { HelperAway, HelperLink } from './link'

const MACHINE = 'this Mac'
/** What a helper says to an ask it does not know. */
const NOT_KNOWN = 'That is not known here.'
const STATES: readonly unknown[] = ['starting', 'running', 'ended'] satisfies FoundComputer['state'][]
const gb = (bytes: number) => bytes / 1024 ** 3
const unknownAnswer = () => new Error('The helper on this Mac answered what is not known here.')

function roomIn(said: unknown): Room {
  if (said === 'yes') return { machine: MACHINE }
  if (said === 'small' || said === 'full') return said
  throw unknownAnswer()
}

/** Nothing from a helper older than this, and nothing half said. */
function keptIn(said: unknown): { of?: ComputerKept } {
  const of = said as Partial<Record<keyof ComputerKept, unknown>> | null | undefined
  const text = (v: unknown): v is string => typeof v === 'string'
  const orNone = (v: unknown): v is string | null => v === null || text(v)
  if (!of || !text(of.projectId) || !text(of.projectName) || !text(of.forUserId) || !text(of.startedAt) || !orNone(of.environment) || !orNone(of.secretHash)) return {}
  return { of: { projectId: of.projectId, projectName: of.projectName, forUserId: of.forUserId, startedAt: of.startedAt, environment: of.environment, secretHash: of.secretHash } }
}

function foundIn(said: unknown): FoundComputer[] {
  if (!Array.isArray(said)) throw unknownAnswer()
  return said.map((c: { id?: unknown; state?: unknown; of?: unknown } | null) => {
    if (typeof c?.id !== 'string' || !STATES.includes(c.state)) throw unknownAnswer()
    return { id: c.id, state: c.state as FoundComputer['state'], machine: MACHINE, ...keptIn(c.of) }
  })
}

export const placeOver = (link: Pick<HelperLink, 'ask'>): ComputerPlace => ({
  room: async size => roomIn(await link.ask('room', { gb: gb(size.memoryBytes) })),
  start: async (id, ticket, of, size) => roomIn(await link.ask('start', { id, ticket, of, gb: gb(size.memoryBytes) })),
  entered: async (id, secretHash) => {
    // An older helper keeps none, which is no reason to turn the Computer away.
    await link.ask('entered', { id, secretHash }).catch((err: unknown) => { if (!(err instanceof Error && err.message.includes(NOT_KNOWN))) throw err })
  },
  found: async () => foundIn(await link.ask('list')),
  end: async (id) => { await link.ask('end', { id }) },
})

/** Holds the certificate, its key and the secret this Site shares with the helper. Unset where none was ever set up. */
const FOLDER = 'COMPUTERS_HELPER_FOLDER'
let place: ComputerPlace | null = null
export const helperSetUp = (): boolean => !!process.env[FOLDER]

export function helperComputers(): ComputerPlace | null {
  if (!helperSetUp()) return null
  if (!place) throw new HelperAway()
  return place
}

/** On this machine's own address alone, unless `COMPUTERS_HELPER_LISTEN` names another: in a container Docker publishes it. */
export async function openHelperLink(port: number, door: (line: Duplex) => void): Promise<() => void> {
  const file = (name: string) => fs.readFileSync(path.join(process.env[FOLDER]!, name))
  const link = new HelperLink({ cert: file('cert.pem'), key: file('key.pem'), secret: file('secret'), door })
  await link.listen(port, process.env.COMPUTERS_HELPER_LISTEN || '127.0.0.1')
  place = placeOver(link)
  return () => { place = null; link.stop() }
}
