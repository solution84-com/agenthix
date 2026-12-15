/**
 * Arguments the tools no longer take and an older caller may still send: a site on an earlier release, a request waiting
 * for approval from before the upgrade, or a connection that kept the tools it was given. Each is refused by its name. An
 * argument nobody knows is left out in silence, so a filter would answer for everything and a change would lose a part.
 */
import { NOTHING_CHANGED } from '../../projects/membership'
import { ControlPlaneError } from './types'

const RETIRED: Record<string, string> = { epicId: `Name the parent as \`parent\`. ${NOTHING_CHANGED}` }

/** `args`: as they were sent, before anything is left out of them. */
export function refuseRetiredArguments(args: unknown): void {
  if (args === null || typeof args !== 'object') return
  for (const [name, says] of Object.entries(RETIRED)) if (Object.prototype.hasOwnProperty.call(args, name)) throw new ControlPlaneError('invalid', says)
}

/** The arguments of each tool call in a request to hq's MCP endpoint: one, or a list of them. */
export function argumentsSent(body: unknown): unknown[] {
  return (Array.isArray(body) ? body : [body]).flatMap((m) => {
    const call = m as { method?: unknown; params?: { arguments?: unknown } } | null | undefined
    return call?.method === 'tools/call' ? [call.params?.arguments] : []
  })
}
