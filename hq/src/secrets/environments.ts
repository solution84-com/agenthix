/**
 * A place's environments: each holds secrets and variables of its own, so that one name has another value in Production
 * than in Staging. Every place has Default from the start, which holds what was there before there were any others and
 * which can't be deleted. A name never changes: approved workflows use it.
 */
import { DEFAULT_ENVIRONMENT, environmentOfWorkflow, validateEnvironmentName } from '@agenthix/core'
import { requireAdministerPlace } from './access'
import { secretsDb } from './db'
import { environmentOf, type Place, type Shelf } from './place'
import { refuse } from './refusal'

export const ENVIRONMENTS_MOST = 20

export async function environmentNames(place: Place): Promise<string[]> {
  const added = (await secretsDb().environments(place)).map(e => e.name)
  return [DEFAULT_ENVIRONMENT, ...added.filter(n => n !== DEFAULT_ENVIRONMENT)]
}

export async function requireEnvironment(shelf: Shelf): Promise<void> {
  const name = environmentOf(shelf)
  if (!(await environmentNames(shelf)).includes(name)) refuse('not_found', `This place has no environment ${name}: it may have been deleted. Reload the page.`)
}

/** What a workflow may name there; null when the place has no such environment. */
export async function namesOfEnvironment(place: Place, environment: string): Promise<{ secretNames: string[]; variableNames: string[] } | null> {
  if (!(await environmentNames(place)).includes(environment)) return null
  const shelf = { ...place, environment }
  const [secretNames, variables] = await Promise.all([secretsDb().secretNames(shelf), secretsDb().variables(shelf)])
  return { secretNames, variableNames: variables.map(v => v.name) }
}

export async function addEnvironment(place: Place, byUserId: string, name: string): Promise<void> {
  await requireAdministerPlace(place, byUserId, 'Adding an environment')
  const valid = validateEnvironmentName(name)
  if (!valid.ok) refuse('invalid', valid.reason!)
  const have = await environmentNames(place)
  // Two that differ only in capitals would be taken for each other.
  const same = have.find(n => n.toLowerCase() === name.toLowerCase())
  if (same) refuse('exists', `This place already has an environment ${same}: choose another name.`)
  if (have.length >= ENVIRONMENTS_MOST) refuse('invalid', `A place has at most ${ENVIRONMENTS_MOST} environments.`)
  if (!(await secretsDb().createEnvironment(place, name, byUserId))) refuse('exists', `This place already has an environment ${name}: choose another name.`)
}

const stillHolds = (name: string) => `${name} still holds secrets or variables: delete them first.`

/** Only an empty one that no approved workflow uses and no Computer has the values of: nothing is lost with it, and nothing stops working. */
export async function deleteEnvironment(shelf: Shelf, byUserId: string): Promise<void> {
  await requireAdministerPlace(shelf, byUserId, 'Deleting an environment')
  const name = environmentOf(shelf)
  if (name === DEFAULT_ENVIRONMENT) refuse('invalid', `${DEFAULT_ENVIRONMENT} can't be deleted: workflows that name no environment use it.`)
  await requireEnvironment(shelf)
  const held = (await namesOfEnvironment(shelf, name))!
  if (held.secretNames.length || held.variableNames.length) refuse('in_use', stillHolds(name))
  const using = (await secretsDb().approvedVersions(shelf)).filter(v => environmentOfWorkflow((v.definition ?? {}) as { environment?: string }) === name).map(v => v.workflowName)
  if (using.length) refuse('in_use', `${name} is used by ${using.join(', ')}: approve a version that uses another environment first.`, using)
  const holding = (await secretsDb().computersHolding(shelf)).environments.filter(e => e === name).length
  if (holding) refuse('in_use', `${holding === 1 ? 'A Computer of this project still has' : `${holding} Computers of this project still have`} the values of ${name}: release ${holding === 1 ? 'it' : 'them'} on the Computers page first.`)
  if (!(await secretsDb().deleteEnvironment(shelf))) refuse('in_use', stillHolds(name))
}

/** Those a project admin said its Computers may have. */
export async function environmentsForComputers(place: Place): Promise<string[]> {
  if (place.type !== 'project') return []
  return (await secretsDb().environments(place)).filter(e => e.forComputers).map(e => e.name)
}

/**
 * *Computers may use this environment*. Agents, and code they write or install, read all that is in it, so turning it
 * on takes `proven`: that the person has just shown who they are (auth/freshProof.ts). Turning it off takes no more
 * than being an administrator, and holds from the next Computer.
 */
export async function setForComputers(shelf: Shelf, byUserId: string, on: boolean, proven: () => void): Promise<void> {
  await requireAdministerPlace(shelf, byUserId, 'Choosing what Computers may use')
  if (shelf.type !== 'project') refuse('invalid', 'Only a project has Computers.')
  await requireEnvironment(shelf)
  if (on) proven()
  await secretsDb().setForComputers(shelf, on, byUserId)
}
