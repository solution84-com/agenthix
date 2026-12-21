/**
 * How a change to the front door's files is made (frontDoor.ts, and HQ's addresses and the preview address, which write
 * the same files): one change at a time, each step said as it runs, and every file it may write kept so that a failure
 * puts each back.
 */
import fs from 'node:fs'
import type { Progress } from '../sockets/lineServer'
import type { Context } from '../service/context'
import { Refusal } from '../owner/results'
import { FRONT_DOOR_FILES, GIVEN_FILES } from './config'

export async function step<T>(progress: (p: Progress) => void, name: string, run: () => Promise<{ value: T; outcome: string }>): Promise<T> {
  progress({ event: 'step', step: name })
  try {
    const { value, outcome } = await run()
    progress({ event: 'stepDone', outcome })
    return value
  } catch (err) {
    progress({ event: 'stepDone', outcome: 'fails' })
    throw err
  }
}

/** Reads every file a change may write, so a failure can put each back as it was, or remove it. */
export function snapshot(ctx: Context): [string[], string | null][] {
  const files = [
    ...FRONT_DOOR_FILES.map(f => ['front-door', f]), [...GIVEN_FILES.certificate], [...GIVEN_FILES.privateKey],
    ['hq', 'settings.json'], ['hq', 'compose.json'],
  ]
  return files.map(parts => {
    try {
      return [parts, fs.readFileSync(ctx.state.path(...parts), 'utf8')]
    } catch {
      return [parts, null]
    }
  })
}

export function restore(ctx: Context, kept: [string[], string | null][]): void {
  for (const [parts, value] of kept) {
    if (value === null) fs.rmSync(ctx.state.path(...parts), { force: true })
    else ctx.state.writePrivate(parts, value)
  }
}

let busy = false

/** One change at a time to the front door, HQ's addresses and the preview address, which all write its files. */
export async function oneFrontDoorChange<T>(run: () => Promise<T>): Promise<T> {
  if (busy) throw new Refusal('busy', 'The front door is already being changed on this machine. Wait for it to finish.')
  busy = true
  try {
    return await run()
  } finally {
    busy = false
  }
}
