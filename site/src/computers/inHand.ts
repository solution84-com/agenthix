/**
 * Asked by the run's gate before it asks a person about start_computer: a conversation that has a Computer already goes
 * on with it, so there is nothing to approve. The call itself is never let through for that, since the Computer may end
 * before it is made, and the call would then start or join another.
 */
import { COMPUTER_IN_USE, COMPUTER_TOOL_NAMES, computerFolder, type ComputerInUse } from '@agenthix/core'
import type { RunContext } from '../agents/runtime/types'
import { callHqData } from '../server/hq/dataClient'

type Asked = { computer?: unknown; environment?: unknown } | null

/** What the agent is told instead, or null when a person is to be asked. */
export async function computerInHand(context: Pick<RunContext, 'runId' | 'capability'>, toolName: string, input: unknown, ask: typeof callHqData = callHqData): Promise<string | null> {
  if (toolName !== COMPUTER_TOOL_NAMES.start || !context.capability) return null
  const { computer, environment } = (input ?? {}) as NonNullable<Asked>
  // Another one, or one with other values: a person decides.
  if (environment) return null
  const has = await (ask(COMPUTER_IN_USE, { runId: context.runId }, context.capability.jwt) as Promise<ComputerInUse>).catch(() => null)
  if (!has?.computerId || has.state === 'ending') return null
  if (computer && computer !== has.computerId) return null
  return `You have this Computer already (${has.computerId}, ${has.state}), so ${toolName} was not run and nobody needs to approve it. ` +
    `Go on with the computer_ tools. Your folder there is ${computerFolder(has.work)}, on the branch ${has.work.branch}. ` +
    `For people to see an app that runs there, leave its server running and call ${COMPUTER_TOOL_NAMES.preview} with its port: an address such as localhost opens for nobody but you.`
}
