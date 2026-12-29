/**
 * A site's further machine that is lost: what it was home to, and bringing that back on the site's other machines from
 * the last hourly backup. The site's first machine does it, and says how far it is each time it is asked.
 */
import { machineNumber, type LostProjects } from '@agenthix/core'
import { ask, type FleetAdmin, type SiteMachinesDeps } from './siteMachines'
import { member } from './removeMachine'

type Of = { fingerprint: string; by: FleetAdmin }
/** `to`: that machine's own name, as the fleet knows it. */
export type Lost = LostProjects

/** A machine of the site by its name in the cluster, as the fleet names it. */
export const machineOfNode = (deps: Pick<SiteMachinesDeps, 'hosts'>, first: string, node: string): string | null =>
  (deps.hosts.list().find(h => h.memberOf?.first === first && h.memberOf.node === node) ?? deps.hosts.byFingerprint(first))?.machineName ?? null

/** Of one that may have left the Site since: then by its name there. */
const nameOf = (deps: Pick<SiteMachinesDeps, 'hosts'>, first: string, node: string): string =>
  (machineNumber(node) === 1 ? deps.hosts.byFingerprint(first) : deps.hosts.list().find(h => h.memberOf?.first === first && h.memberOf.node === node))?.machineName ?? node

const named = (deps: SiteMachinesDeps, first: string, lost: LostProjects): Lost => ({
  ...lost, to: lost.to && machineOfNode(deps, first, lost.to),
  projects: lost.projects.map(p => ({
    ...p, ...(p.from ? { from: nameOf(deps, first, p.from) } : {}), ...(p.outOfReach ? { outOfReach: { ...p.outOfReach, on: nameOf(deps, first, p.outOfReach.on) } } : {}),
  })),
})

export async function lostProjects(deps: SiteMachinesDeps, { fingerprint, by }: Of): Promise<Lost> {
  const { first, id } = member(deps, fingerprint).memberOf
  if (!deps.hosts.byFingerprint(first)) return { answers: false, since: null, projects: [], to: null }
  return named(deps, first, await ask(deps, first, { op: 'cluster.lost', membershipId: id }, by))
}

/** `name`: what hq calls it, for the record. */
export async function giveUpProject(deps: SiteMachinesDeps, { fingerprint, by }: Of, project: string, name: string | null): Promise<Lost> {
  const { machineName, memberOf: { first, id } } = member(deps, fingerprint)
  const lost = named(deps, first, await ask(deps, first, { op: 'cluster.giveUp', membershipId: id, project }, by))
  await deps.activity.record(by.userId, 'machine.projectGivenUp', `${name ?? 'A project'}, on ${machineName}`, true)
  return lost
}

export async function restoreProjects(deps: SiteMachinesDeps, { fingerprint, by }: Of, projects: string[]): Promise<Lost> {
  const { machineName, memberOf: { first, id } } = member(deps, fingerprint)
  const lost = named(deps, first, await ask(deps, first, { op: 'cluster.restore', membershipId: id, projects }, by))
  const n = lost.projects.filter(p => p.restoring).length
  await deps.activity.record(by.userId, 'machine.projectsRestored', `${machineName}: ${n} ${n === 1 ? 'project' : 'projects'}`, true)
  return lost
}
