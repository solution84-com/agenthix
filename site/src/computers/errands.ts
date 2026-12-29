/**
 * What the Site wants done inside a Computer, which it cannot reach: the Computer asks, and is answered with it. Held in
 * memory alone: hq asks again for a save that was not answered, and an agent is told of what it asked for.
 */
import { randomUUID } from 'node:crypto'
import type { ComputerSaveResult } from '@agenthix/core'

/** `args` are for the Computer to read (computer/system/usr/local/lib/agenthix/tools.mjs). */
export type Errand = { id: string; ask: string; args?: unknown }
/** What the Computer says as it asks: what it is doing already, and what came of what it did. */
export type Said = { inHand?: unknown; answers?: unknown }
type Wanted = Errand & { done: (answer: unknown) => void }
/** Under the shortest a network between the two lets a quiet request last. */
const HOLD_MS = 25_000
const SAVE_MS = 12 * 60_000

export class Errands {
  private readonly wanted = new Map<string, Map<string, Wanted>>()
  private readonly asking = new Map<string, () => void>()
  private readonly saving = new Map<string, Promise<ComputerSaveResult>>()

  constructor(private readonly holdMs = HOLD_MS) {}

  /** The Computer's own call, answered with all it is to do and is not doing yet, or after a while with nothing. */
  async next(computerId: string, said: Said, gone: AbortSignal): Promise<Errand[]> {
    for (const { id, answer } of listOf(said.answers)) this.wanted.get(computerId)?.get(String(id))?.done(answer)
    const inHand = new Set(Array.isArray(said.inHand) ? said.inHand : [])
    // One that asks again has lost its first.
    this.asking.get(computerId)?.()
    const now = () => [...this.wanted.get(computerId)?.values() ?? []].filter(e => !inHand.has(e.id)).map(({ id, ask, args }) => ({ id, ask, args }))
    if (!now().length && !gone.aborted) {
      await new Promise<void>((resolve) => {
        const end = () => {
          clearTimeout(timer)
          gone.removeEventListener('abort', end)
          if (this.asking.get(computerId) === end) this.asking.delete(computerId)
          resolve()
        }
        const timer = setTimeout(end, this.holdMs)
        gone.addEventListener('abort', end, { once: true })
        this.asking.set(computerId, end)
      })
    }
    return now()
  }

  /** What the Computer answered, or null when it did not within `withinMs`. */
  ask(computerId: string, ask: string, args: unknown, withinMs: number, id: string = randomUUID()): Promise<unknown> {
    const its = this.wanted.get(computerId) ?? new Map<string, Wanted>()
    this.wanted.set(computerId, its)
    return new Promise<unknown>((resolve) => {
      const done = (answer: unknown) => {
        clearTimeout(timer)
        its.delete(id)
        if (!its.size && this.wanted.get(computerId) === its) this.wanted.delete(computerId)
        resolve(answer)
      }
      const timer = setTimeout(() => done(null), withinMs)
      its.set(id, { id, ask, args, done })
      this.asking.get(computerId)?.()
    })
  }

  /** Asked while one is under way, it waits for that one. */
  save(computerId: string, withinMs = SAVE_MS): Promise<ComputerSaveResult> {
    const under = this.saving.get(computerId)
    if (under) return under
    const mine = this.ask(computerId, 'save', undefined, withinMs).then(saveResult).finally(() => this.saving.delete(computerId))
    this.saving.set(computerId, mine)
    return mine
  }
}

const short = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : '')
const listOf = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50) : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')

/** Everything in a Computer may be working for someone else, so its answer is read as nothing but these few words. */
function saveResult(answer: unknown): ComputerSaveResult {
  const a = answer as { saved?: unknown; problems?: unknown } | null
  if (!a || !Array.isArray(a.saved) || !Array.isArray(a.problems)) return { saved: false, branches: [], why: 'The Computer did not answer.' }
  const branches = listOf(a.saved).map(b => ({ folder: short(b.folder, 100), branch: short(b.branch, 250) }))
  const problems = listOf(a.problems).map(p => `${short(p.folder, 100)}: ${short(p.why, 500)}`)
  return a.problems.length ? { saved: false, branches, why: problems.join('\n').slice(0, 2000) || 'The Computer did not say why.' } : { saved: true, branches }
}

export const errands = new Errands()
