/** The steps of a change: each told to whoever asked as it begins and ends, and to the host service's log. */
import type { Context } from '../service/context'
import type { Progress } from '../sockets/lineServer'

export type Step = <T>(name: string, work: () => Promise<T>, outcome?: (value: T) => string) => Promise<T>

/** What went wrong, in words, without the full stop at its end. */
export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).replace(/\.$/, '')

/** `what` names the change in the log. */
export function stepsOf(ctx: Pick<Context, 'log'>, what: string, progress: (p: Progress) => void = () => {}): Step {
  return async (name, work, outcome = () => 'done') => {
    progress({ event: 'step', step: name })
    try {
      const value = await work()
      const said = outcome(value)
      ctx.log?.(`${what}: ${name}: ${said}.`)
      progress({ event: 'stepDone', outcome: said })
      return value
    } catch (err) {
      ctx.log?.(`${what}: ${name}: failed: ${errorText(err)}.`)
      throw err
    }
  }
}
