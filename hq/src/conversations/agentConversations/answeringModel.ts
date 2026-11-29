/**
 * Whether a working model serves the asked agent in its project, resolved as its answering run would be
 * (answeringWorker.ts): the place's models with no person, and its provider one a run that runs as the project can be
 * given (routing/reaching.ts; a person's subscription never is). Both halves of `buildContext`'s `credentialProblem`.
 *
 * Asked before the ask spends an exchange (askAgent.ts), so an ask that cannot be answered is refused up front with
 * the reason, instead of failing on the site. The resolver's own words are not passed on: they can name providers.
 */
import { chooseBoundaryRun } from '../../agents/runModel'
import { runModelAccess } from '../../routing/reaching'

export async function answeringModelServes(projectId: string, agentId: string): Promise<boolean> {
  const choice = await chooseBoundaryRun({ type: 'project', id: projectId }, agentId, null)
  if (!choice.resolution || choice.problem) return false
  // No `grantTo`: nothing is granted, and a subscription, which an answering run is never given, reads as none.
  return (await runModelAccess(choice.resolution, [])) !== null
}

/** What the asking run is told: the place, that it has no working model, and who can set one up. */
export function noModelRefusal(asked: string, place: string): string {
  return `${place} has no working model for ${asked} to answer with, so nobody was asked and no exchange was spent. ` +
    'An organisation admin can set one up under Manage organisation › AI. Carry on without asking.'
}
