/**
 * The projects that move off a machine that leaves its site, each with its size and whether it has moved. The site says
 * how many are left each time; which those are is asked of it only when that number changes.
 */
import type { MachineLeaving } from '@agenthix/core'
import type { Leaving, MovingOff, NowMoving } from '../state/removal'
import type { HqLink } from '../hq/link'
import { machineOfNode } from './lostMachine'
import { projectNames } from './projectNames'
import { ask, type FleetAdmin, type SiteMachinesDeps } from './siteMachines'

type Deps = SiteMachinesDeps & { link: HqLink }
type Of = { first: string; membershipId: string; by: FleetAdmin }

/** Null when the site didn't say. */
export const holdsNow = (deps: SiteMachinesDeps, { first, membershipId, by }: Of) =>
  ask(deps, first, { op: 'cluster.holds', membershipId }, by).catch(() => null)

export async function movingOff(deps: Deps, of: Of, { its: before, moving }: Pick<Leaving, 'its' | 'moving'>, left: number): Promise<MovingOff[] | undefined> {
  if (before ? before.filter(p => !p.moved).length === left : !left) return before
  const holds = await holdsNow(deps, of)
  if (!holds) return before
  const names = await projectNames(deps, holds.projects, of.by)
  const there = holds.projects.map((id): MovingOff => {
    const bytes = holds.plan?.projects.find(p => p.id === id)?.bytes ?? before?.find(p => p.id === id)?.bytes
    return { id, name: names.get(id) ?? null, moved: false, ...(bytes === undefined ? {} : { bytes }) }
  })
  const gone = (before ?? []).filter(p => !holds.projects.includes(p.id))
  return [...gone.map(p => ({ ...p, moved: true, ...(p.id === moving?.id && moving.to ? { to: moving.to } : {}) })), ...there]
}

export async function nowMoving(deps: Deps, { first, by }: Of, moving: NonNullable<MachineLeaving['moving']>): Promise<NowMoving> {
  const { project, waitsFor, to, locked } = moving
  return {
    id: project, project: (await projectNames(deps, [project], by)).get(project) ?? null,
    to: machineOfNode(deps, first, to), ...(waitsFor ? { waitsFor } : {}), ...(locked ? { locked } : {}),
  }
}
