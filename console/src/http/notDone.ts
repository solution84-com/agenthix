import type { Response } from 'express'
import { HostCommandError } from '../hosts/commands'
import { HqCallError, HqUnavailableError } from '../hq/link'
import { OutcomeUnknown, Refused } from '../join/siteMachines'

/** It did not happen, and the same request may go through the next time. */
function passing(err: unknown): string | null {
  if (err instanceof HqUnavailableError) return 'unavailable'
  if (err instanceof HostCommandError) return err.code === 'not_pinned' ? null : err.code
  if (err instanceof HqCallError) return err.code === 'failed' || err.code === 'rate_limited' ? err.code : null
  return err instanceof Refused && err.code === 'busy' ? 'busy' : null
}

/**
 * Answers a request that failed, in the failure's own words. `no_answer` (504): whether it was carried out is not known,
 * which the screens must not call undone. A failure that may pass is a 502. The screens offer to try both again; a
 * refusal is a 409, which they don't.
 */
export function notDone(res: Response, err: unknown, otherwise: string, refusal = 'conflict'): void {
  const code = err instanceof OutcomeUnknown ? 'no_answer' : passing(err)
  res.status(code === 'no_answer' ? 504 : code ? 502 : 409).json({ error: code ?? refusal, message: err instanceof Error ? err.message : otherwise })
}
