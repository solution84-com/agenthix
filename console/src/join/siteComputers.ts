/** Whether Computers may be started on a machine of a site, itself or a further one, set at the site's first machine. */
import { ask, type FleetAdmin, type SiteMachinesDeps } from './siteMachines'

export async function setComputers(deps: SiteMachinesDeps, { fingerprint: first, by }: { fingerprint: string; by: FleetAdmin }, { node, membershipId }: { node: string; membershipId?: string }, on: boolean): Promise<void> {
  const machine = deps.hosts.list().find(h => h.memberOf?.first === first && h.memberOf.node === node)
  await ask(deps, first, { op: 'cluster.computers', node, ...(machine ? { membershipId: membershipId ?? machine.memberOf!.id } : {}), on }, by)
  // Its figures say which are off, and the page is read again right after this.
  await ask(deps, first, { op: 'figures.read' }, by).catch(() => {})
  await deps.activity.record(by.userId, on ? 'machine.computersOn' : 'machine.computersOff', (machine ?? deps.hosts.byFingerprint(first))?.machineName ?? node, true)
}
