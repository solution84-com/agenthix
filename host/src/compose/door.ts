/**
 * How HQ and its site are started while they are locked (`lifecycle/lock.ts`). `trial`: a new version is being checked:
 * it starts nothing, sends nothing and cleans nothing up, and nobody is let in. `closed`: it runs as it always does, and
 * nobody is let in until it is known to run well. Closed is HQ without its published port and off the front door's
 * network; its own site reaches it all the same.
 */
import { STOPPED_FOR_ENV, stoppedForText, UPGRADE_TRIAL_ENV, type StoppedFor } from '@agenthix/core'

export type Door = 'open' | 'closed' | 'trial'
/**
 * `restoredFrom`: when the backup HQ came back from was taken. It takes back what its sites hold only when it knows it was
 * restored. `stoppedFor`: for the site, whose runs were ended by it.
 */
export type StartAs = { door?: Door; restoredFrom?: string; stoppedFor?: StoppedFor }

type Service = { environment?: Record<string, string>; ports?: string[]; networks?: string[] | Record<string, unknown> }
type Project = { services: Record<string, object> }

const TRIAL = { [UPGRADE_TRIAL_ENV]: 'true' }

export function withDoor<T extends Project>(project: T, { door = 'open', restoredFrom, stoppedFor }: StartAs = {}): T {
  const services: Record<string, Service> = { ...project.services }
  for (const name of ['hq-server', 'site']) {
    const service = services[name]
    if (!service) continue
    services[name] = {
      ...service,
      environment: {
        ...service.environment, ...(door === 'trial' ? TRIAL : {}), ...(restoredFrom && name === 'hq-server' ? { HQ_RESTORED_FROM: restoredFrom } : {}),
        ...(stoppedFor && name === 'site' ? { [STOPPED_FOR_ENV]: stoppedForText(stoppedFor) } : {}),
      },
    }
  }
  const web = services['hq-web']
  if (web && door !== 'open') {
    const { ports: _, networks = [], ...rest } = web
    const inside = Array.isArray(networks) ? networks.filter(n => n !== 'edge') : Object.fromEntries(Object.entries(networks).filter(([n]) => n !== 'edge'))
    services['hq-web'] = { ...rest, networks: inside }
  }
  return { ...project, services }
}
