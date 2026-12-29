/**
 * Asks a Computer for something, from whichever of the Site's processes the run is in: Computers call the Site's own
 * process alone (door.ts), so one for another machine asks through it.
 */
import { errands } from './errands'

/** Between this Site's own processes. */
export const ASK_COMPUTER = 'computer'
export type ComputerWant = { computerId: string; ask: string; args: unknown; withinMs: number; id: string }

let through: ((what: string, params: unknown) => Promise<unknown>) | null = null
export const askComputersBy = (line: typeof through): void => { through = line }

/** Null when the Computer did not answer in time. */
export function askComputerHere(want: unknown): Promise<unknown> {
  const { computerId, ask, args, withinMs, id } = want as ComputerWant
  return errands.ask(computerId, ask, args, withinMs, id)
}

export const askComputer = (want: ComputerWant): Promise<unknown> => (through ? through(ASK_COMPUTER, want) : askComputerHere(want))
