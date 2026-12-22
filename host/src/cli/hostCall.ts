/**
 * How a CLI command talks to the owner socket (run.ts and each command's own module): one request, its progress
 * printed as it comes, and its answer or its refusal; and the person's yes or no.
 */
import type { HostRefusal } from '@agenthix/core'
import type { Progress } from '../sockets/lineServer'
import { joined, joinWaiting } from './consoleWords'
import { wrap } from './words'

export type Io = {
  out: (text: string) => void
  /** Without a line end, for a step whose outcome follows on the same line. */
  write: (text: string) => void
  err: (text: string) => void
  /** A line from the person; null when there is no one to ask (no terminal, or input closed). */
  ask: (prompt: string) => Promise<string | null>
  /** As `ask`, not shown as it is typed: for a key. Without it, `ask` stands in (a test, or input piped in). */
  secret?: (prompt: string) => Promise<string | null>
}

export type Send = (request: unknown, onProgress: (p: Progress) => void) => Promise<Record<string, unknown>>

export class Refused extends Error {
  constructor(readonly refusal: HostRefusal) {
    super(refusal.message)
  }
}

export async function call<T>(send: Send, io: Io, request: unknown): Promise<T> {
  let open = false
  const answer = await send(request, p => {
    if (p.event === 'step') {
      io.write(`${p.step} ${'.'.repeat(Math.max(3, 52 - p.step.length))} `)
      open = true
    } else if (p.event === 'stepDone') {
      io.out(p.outcome)
      open = false
    } else if (p.event === 'join') io.out(joinWaiting(p.machine, p.fingerprint))
    else if (p.event === 'joined') io.out(joined(p.machine, p.consoleFingerprint, p.hqAddress))
    else io.out(p.text.includes('\n') ? p.text : wrap(p.text))
  })
  if (open) io.out('')
  if (answer.ok !== true) throw new Refused((answer.refusal as HostRefusal) ?? { code: 'failed', message: 'The host service refused.' })
  return answer.result as T
}

export async function confirm(io: Io, question: string, yes: boolean): Promise<boolean> {
  if (yes) return true
  const answer = await io.ask(`${question} [y/N] `)
  if (answer === null) {
    io.err(wrap('Nothing to ask with: run it in a terminal, or add --yes.'))
    return false
  }
  return /^y(es)?$/i.test(answer.trim())
}

/** A confirmation whose "no" ends the command: it says so, since nothing else would. */
export async function confirmOrLeave(io: Io, question: string, yes: boolean): Promise<boolean> {
  if (await confirm(io, question, yes)) return true
  io.out('Nothing was changed.')
  return false
}
