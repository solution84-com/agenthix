/**
 * Changes of a plan made at the same time (records.md RM10). Each is one transaction, and they take what they hold in one
 * order: the lock on all parents, then the parent, then the tasks by id, then the milestone. Deleting a row also takes the
 * rows that point to it, in no order of ours, so two may still each wait for the other; Postgres ends one, and it is asked
 * again. What was deleted meanwhile is answered as *not found*, as it would be a moment later.
 */
import { HttpError } from 'wasp/server'

const TRIES = 5

const codeOf = (err: unknown) => {
  const { code, meta, message } = (err ?? {}) as { code?: string; meta?: { code?: string }; message?: string }
  return { code, sql: meta?.code, message: typeof message === 'string' ? message : '' }
}
/** Prisma says it as a conflict of writes; a raw query gives Postgres's own code. */
const isDeadlock = (err: unknown): boolean => {
  const { code, sql, message } = codeOf(err)
  return code === 'P2034' || sql === '40P01' || /deadlock detected|40P01/.test(message)
}
/** A row the change is of, or points to, is there no more. */
const isGone = (err: unknown): boolean => {
  const { code, sql } = codeOf(err)
  return code === 'P2025' || code === 'P2003' || sql === '23503'
}

/** `change`: one whole transaction, with nothing done outside it. `notFound`: what is said when what it changes is gone. */
export async function atOnce<T>(change: () => Promise<T>, notFound: string): Promise<T> {
  for (let tried = 1; ; tried++) {
    try {
      return await change()
    } catch (err) {
      if (isGone(err)) throw new HttpError(404, notFound)
      if (!isDeadlock(err) || tried === TRIES) throw err
      await new Promise(resolve => setTimeout(resolve, 10 * tried * (1 + Math.random())))
    }
  }
}
