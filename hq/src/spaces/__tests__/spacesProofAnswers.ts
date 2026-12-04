/**
 * Asking the proof's entries and comparing what came back (spacesProofLists.integration.test.ts). An answer is kept
 * as text with its times blanked, since a time is not a project; a refusal is kept as its status and words.
 */
import type { Entry } from './spacesProofEntries'
import type { ProofWorld } from './spacesProofWorld'

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

export function normalised(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, v) {
    const raw = this[key]
    if (raw instanceof Date || (typeof v === 'string' && ISO.test(v))) return '<time>'
    if (typeof v === 'bigint') return v.toString()
    return v
  }) ?? 'undefined'
}

async function answerOf(entry: Entry, user: { id: string }, w: ProofWorld): Promise<string> {
  try {
    return normalised(await entry.call(user, w))
  } catch (err) {
    const e = err as { statusCode?: number; message?: string }
    return `refused ${e.statusCode ?? 'thrown'}: ${e.message}`
  }
}

export type Answers = Record<string, Record<string, string>>

export async function answersOf(entries: Entry[], asking: Record<string, { id: string }>, w: ProofWorld): Promise<Answers> {
  const out: Answers = {}
  for (const [who, user] of Object.entries(asking)) {
    out[who] = {}
    for (const e of entries) out[who][e.name] = await answerOf(e, user, w)
  }
  return out
}

/** For each viewer, the entries whose answer changed. */
export function differing(before: Answers, after: Answers): Record<string, string[]> {
  return Object.fromEntries(Object.keys(before).map(who => [
    who, Object.keys(before[who]!).filter(name => before[who]![name] !== after[who]![name]),
  ]))
}

const S9B = ['admins', 'closedAt', 'id', 'key', 'lastActivityAt', 'memberCount', 'name', 'space']

/**
 * Whether `after` is `before` plus S9b facts of `hidden` and nothing else: every object naming it has exactly S9b's
 * fields, and taking those objects out leaves `before`.
 */
export function factsOnly(before: string, after: string, hidden: { id: string }): boolean {
  let onlyFacts = true
  const stripped = JSON.stringify(JSON.parse(after), (_k, v) => {
    if (Array.isArray(v)) {
      return v.filter(item => {
        if (!item || typeof item !== 'object' || (item as { id?: string }).id !== hidden.id) return true
        if (Object.keys(item).sort().join() !== S9B.join()) onlyFacts = false
        return false
      })
    }
    return v
  })
  return onlyFacts && stripped === before
}
