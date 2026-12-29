import { Link } from '../../router'
import type { FleetHost } from '../dashboard/types'

/** Why the site can run no Computer, and what would give it one (board D). Nothing while one of its machines can, or while not known. */
export function NoComputers({ host, members }: { host: FleetHost; members: FleetHost[] }) {
  const machine = host.figures?.machine
  if (!machine) return null
  if (machine.dockersOwn) {
    return (
      <div className="mt-3 space-y-1 text-small text-text-secondary">
        <p><b className="font-semibold text-text-primary">This Mac can't run Computers.</b> Computers need a Linux machine with hardware virtualisation.</p>
        <p>
          A Mac is a solo setup: HQ and one machine. It never shares a site with other machines. To have Computers, run Agenthix on a Linux machine with
          hardware virtualisation, or <Link to="/fleet/add" className="font-medium text-accent hover:underline">add a Linux machine as a site of its own</Link>.
        </p>
      </div>
    )
  }
  if (!machine.takesMachines || [host, ...members].some(m => m.figures?.machine.hardwareVirtualisation !== false)) return null
  const several = members.length > 0
  return (
    <div className="mt-3 text-small text-text-secondary">
      <p>
        <b className="font-semibold text-text-primary">{several ? "These machines can't run Computers." : "This machine can't run Computers."}</b>{' '}
        {several ? 'They have' : 'It has'} no hardware virtualisation, as most ordinary cloud servers don't. {several ? 'They' : 'It'} still {several ? 'hold' : 'holds'} projects
        and {several ? 'run' : 'runs'} agents. For Computers, add a machine with hardware virtualisation to this site.
      </p>
    </div>
  )
}
