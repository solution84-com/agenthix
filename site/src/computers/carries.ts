/**
 * Connections to what listens in a Computer. The Site can't reach into one, so it asks for each: the Computer connects to
 * its own port, dials the Site's door, and the two are joined there (computer/system/usr/local/lib/agenthix/carry.mjs).
 */
import { randomUUID } from 'node:crypto'
import type { Duplex } from 'node:stream'
import { errands, type Errands } from './errands'

/** Of one Computer at once: a dev server's page asks for hundreds of files, and the rest wait their turn. */
const AT_ONCE = 64
const WITHIN_MS = 15_000

export class NotAnswering extends Error {}

export class Carries {
  private readonly coming = new Map<string, { computerId: string; take: (socket: Duplex) => void }>()
  private readonly open = new Map<string, number>()
  private readonly turns = new Map<string, (() => void)[]>()

  constructor(private readonly its: Errands = errands, private readonly withinMs = WITHIN_MS, private readonly atOnce = AT_ONCE) {}

  /** Throws `NotAnswering` when nothing listens there, or the Computer does not come. `gone`: whoever wanted it left. */
  async connect(computerId: string, port: number, gone?: AbortSignal): Promise<Duplex> {
    await this.turn(computerId)
    try {
      if (gone?.aborted) throw new NotAnswering()
      const socket = await this.carried(computerId, port)
      socket.once('close', () => this.done(computerId))
      return socket
    } catch (err) {
      this.done(computerId)
      throw err
    }
  }

  /** The Computer's own connection, let in by the door. False when it was not asked for, or no more. */
  arrived(computerId: string, id: string, socket: Duplex): boolean {
    const wanted = this.coming.get(id)
    if (wanted?.computerId !== computerId) return false
    this.coming.delete(id)
    wanted.take(socket)
    return true
  }

  private carried(computerId: string, port: number): Promise<Duplex> {
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      this.coming.set(id, { computerId, take: resolve })
      // Whatever it answers: by the time it says that it has connected, this was taken.
      void this.its.ask(computerId, 'carry', { port }, this.withinMs, id).then(() => { if (this.coming.delete(id)) reject(new NotAnswering()) })
    })
  }

  private turn(computerId: string): Promise<void> | void {
    const now = this.open.get(computerId) ?? 0
    if (now < this.atOnce) {
      this.open.set(computerId, now + 1)
      return
    }
    return new Promise((resolve) => { this.turns.set(computerId, [...this.turns.get(computerId) ?? [], resolve]) })
  }

  private done(computerId: string): void {
    const next = this.turns.get(computerId)?.shift()
    if (next) return next()
    this.turns.delete(computerId)
    const left = (this.open.get(computerId) ?? 1) - 1
    if (left > 0) this.open.set(computerId, left)
    else this.open.delete(computerId)
  }
}

export const carries = new Carries()
