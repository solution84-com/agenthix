/**
 * What `front-door` reads before it changes anything (frontDoor.ts): the front door's settings, what it would serve,
 * and what stands in its way, in the words a refusal says.
 */
import { FRONT_DOOR_PORTS } from '@agenthix/core'
import { installed, type Context, type StoredHq } from '../service/context'
import { cmd } from '../cli/words'
import { filesHostProblem, hostNameProblem, hostOf, type FrontDoorSettings } from './config'
import { EVERY_ADDRESS, portProblems } from '../install/portCheck'

export function frontDoorSettings(ctx: Context): FrontDoorSettings | null {
  return ctx.state.readJson('front-door', 'settings.json') as FrontDoorSettings | null
}

/** What `front-door` reads before it asks anything: what it would serve, and what stands in its way. */
export type FrontDoorCheck = {
  on: boolean
  address: string | null
  /** Where hq-web listens on the machine, for a web server of the machine's own. */
  listen: { bind: string; port: number } | null
  filesHost: string | null
  /** Why the front door cannot serve HQ at its address; null when it can. */
  problem: string | null
  busyPorts: number[]
  /** Who holds each of them, in the check's words (install/portCheck.ts). */
  busy: { port: number; what: string }[]
  /** Why turning it on would be refused, in the words the refusal says; null when it would go ahead. */
  refusal: { code: 'not_installed' | 'conflict' | 'malformed'; message: string } | null
}

function whyNot(hq: StoredHq | undefined): string | null {
  if (!hq) return null
  const host = hostOf(hq.address)
  if (!hq.address.startsWith('https://')) {
    return `HQ's address, ${hq.address}, is plain http. The front door serves HQ over https, with certificates, so it needs an https address with a host name.`
  }
  const problem = hostNameProblem(host)
  return problem ? `HQ's address, ${hq.address}, cannot have a certificate: ${problem}.` : null
}

export async function frontDoorCheck(ctx: Context, requestedFiles?: string, given = false): Promise<FrontDoorCheck> {
  const here = installed(ctx).hq
  const hq = here?.settings
  const on = frontDoorSettings(ctx)?.on === true
  const busy = hq && !on
    ? (await portProblems(ctx, FRONT_DOOR_PORTS.map(port => ({ port, part: 'front-door' as const, bind: EVERY_ADDRESS })))).map(p => ({ port: p.port, what: p.what }))
    : []
  const busyPorts = busy.map(b => b.port)
  const filesHost = hq ? requestedFiles?.toLowerCase() ?? (given ? keptGivenHost(ctx) : defaultFilesHost(hq)) : null
  const problem = whyNot(hq)
  const check: FrontDoorCheck = {
    on, address: hq?.address ?? null, listen: hq && here.port !== null ? { bind: hq.bind, port: here.port } : null, filesHost, problem, busyPorts, busy, refusal: null,
  }
  check.refusal = refusalOf(ctx, check, given)
  return check
}

function refusalOf(ctx: Context, c: FrontDoorCheck, given: boolean): FrontDoorCheck['refusal'] {
  const machine = ctx.machine.name
  if (!c.address || !c.listen) return { code: 'not_installed', message: `No HQ here: the front door serves HQ, and ${machine} runs none.` }
  if (c.problem) return { code: 'conflict', message: `${c.problem} Nothing changed.` }
  // With a certificate given and no files host, files are downloads only (ADR-0114): there is no host to check.
  const filesProblem = !c.filesHost ? (given ? null : 'it has none')
    : filesHostProblem(c.filesHost, c.address)
  if (filesProblem) return { code: 'malformed', message: `Files cannot be served from ${c.filesHost}: ${filesProblem}. Nothing changed.` }
  if (c.busy.length === 0) return null
  return {
    code: 'conflict',
    message: `Refused on ${machine}: ${c.busy.map(b => b.what).join(' ')} Free ${c.busy.length === 1 ? 'it' : 'them'} first — or, if it is a web ` +
      `server of your own, keep it and point it at HQ on ${c.listen.bind}:${c.listen.port}: ${cmd('front-door')} prints the steps. Nothing was changed.`,
  }
}

function keptGivenHost(ctx: Context): string | null {
  const origin = frontDoorSettings(ctx)?.given?.filesOrigin
  return origin ? hostOf(origin) : null
}

function defaultFilesHost(hq: StoredHq): string | null {
  if (hq.filesOrigin) return hostOf(hq.filesOrigin)
  return hq.address.startsWith('https://') ? `files.${hostOf(hq.address)}` : null
}
