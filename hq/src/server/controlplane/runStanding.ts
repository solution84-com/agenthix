/**
 * An agent's act on the data path checks that the person its run is for may still work in the run's project
 * (adr-0101, adr-0102; spaces spec S18): at each call, so a person made a Viewer or taken out of the project, or the
 * project closed, stops the run's next act. A chat in its person's own storage has no project, and answers to its
 * person alone, whom `actingPerson` checks is still in the organisation.
 */
import { projectStanding } from '../../projects/membership'
import { CLOSED_REFUSAL, isProjectClosed } from '../../projects/closedProject'
import { ControlPlaneError, type RunCaller } from './types'
import { actingPerson, isOwnStorageChat } from './runPerson'

const NOTHING_CHANGED = 'Nothing was changed.'

export async function requireRunPersonWorks(ctx: RunCaller, what: string): Promise<void> {
  const { claims } = ctx
  if (isOwnStorageChat(claims)) return
  const { userId } = await actingPerson(ctx, what)
  const projectId = claims.projectId
  const standing = projectId ? await projectStanding(projectId, userId) : 'none'
  if (standing === 'works') return
  if (standing === 'none' || !projectId) {
    throw new ControlPlaneError('forbidden', `${what} is refused: the person this run works for is not a member of this project. ${NOTHING_CHANGED}`)
  }
  if (await isProjectClosed(projectId)) throw new ControlPlaneError('forbidden', `${what} is refused. ${CLOSED_REFUSAL} ${NOTHING_CHANGED}`)
  throw new ControlPlaneError('forbidden', `${what} is refused: the person this run works for can only view this project. ${NOTHING_CHANGED}`)
}
