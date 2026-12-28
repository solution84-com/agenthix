/**
 * The five knowledge tools for a worker's run (agent knowledge spec, part 3, *Serving*): data-path-only, forwarded by
 * the run's site, which fills in the calling run's id as it does for set_result. What a call reaches is built from
 * the run's capability alone (knowledgeReach.ts); the knowledge service validates the tool's own input and answers
 * its text. A conversation's lead reaches the same service through its own tools (conversations/memory/
 * leadKnowledgeTools.ts), so a turn is refused here. A person's connection reaches it here, in the projects it may
 * reach, naming the version each save started from.
 *
 * The site names the run, and hq checks it as set_result does: it must be a run of the capability's own session (and
 * task), since the id keys the call's rate limit and the record of who changed what.
 */
import {
  deleteKnowledge, editKnowledge, knowledgeAnswers, readKnowledge, searchKnowledge, writeKnowledge, type KnowledgeReach,
} from '../../knowledge'
import { splitName } from '../../knowledge/reach'
import { ControlPlaneError, type CallerContext, type ConnectionCaller } from './types'
import { actingPerson } from './runPerson'
import { connectionReach, runReach } from './knowledgeReach'
import { projectsVisibleToRun } from './runProjectScope'
import { runOfCapability } from './capabilityRun'

type KnowledgeCall = (reach: KnowledgeReach, params: unknown) => Promise<string>
type WithRun = Record<string, unknown> & { runId?: string }

/** The level a call names, by its page, its scope or its path. */
function levelNamed({ page, scope, path }: Record<string, unknown>): string | null {
  if (typeof scope === 'string') return scope.replace(/:$/, '')
  const name = page ?? path
  return typeof name === 'string' ? splitName(name)?.level ?? null : null
}

/** A connection's call: its person's pages, in the projects it reaches. A refusal is an error, so a script can tell. */
async function throughConnection(ctx: ConnectionCaller, tool: string, params: Record<string, unknown>): Promise<string> {
  if (!Object.prototype.hasOwnProperty.call(knowledgeAnswers, tool)) throw new ControlPlaneError('forbidden', `${tool} is not available through a connection`)
  const reach = await connectionReach(ctx.connection, await projectsVisibleToRun(ctx, tool), levelNamed(params))
  const { text, refused } = await knowledgeAnswers[tool as keyof typeof knowledgeAnswers](reach, params)
  if (refused) throw new ControlPlaneError(refused, text)
  return text
}

function knowledgeOp(tool: string, call: KnowledgeCall) {
  return async (ctx: CallerContext, args: WithRun): Promise<string> => {
    if (ctx.kind === 'connection') return throughConnection(ctx, tool, args ?? {})
    if (ctx.kind !== 'run') throw new ControlPlaneError('forbidden', `${tool} is for an agent's run`)
    const { runId, ...params } = args ?? {}
    if (!runId) throw new ControlPlaneError('invalid', `${tool} needs the run it is called from, which this site did not say`)
    const { claims } = ctx
    // The site leaves a never-listed tool out of the run's list; refused here too, so no other caller gets round it.
    if (claims.permissions.neverTools.includes(tool)) throw new ControlPlaneError('forbidden', `${tool} is not available for this agent`)
    if (!(await runOfCapability(claims, runId))) throw new ControlPlaneError('forbidden', `${tool} names a run that is not this one`)
    const { userId } = await actingPerson(ctx, tool)
    return call(await runReach(claims, userId, runId), params)
  }
}

export const searchKnowledgeOp = knowledgeOp('search_knowledge', searchKnowledge)
export const readKnowledgeOp = knowledgeOp('read_knowledge', readKnowledge)
export const writeKnowledgeOp = knowledgeOp('write_knowledge', writeKnowledge)
export const editKnowledgeOp = knowledgeOp('edit_knowledge', editKnowledge)
export const deleteKnowledgeOp = knowledgeOp('delete_knowledge', deleteKnowledge)
