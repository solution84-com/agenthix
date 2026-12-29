/** A machine of the suite's as the host service's own code sees one, and its power. */
import { spawnSync } from 'node:child_process'
import type { Machine as HostMachine } from '../../../host/src/cluster/machine'
import { MACHINES, start } from '../../../scripts/cluster/machines.mjs'
import { type Machine, must, run } from './cluster'

/** The host service's own scripts, run on a machine of the suite's. */
export const hostOf = (m: Machine) => ({
  ok: (command: readonly string[], options?: { input?: string }) =>
    Promise.resolve(must(run(m, command.map(a => `'${a.replaceAll("'", `'\\''`)}'`).join(' '), options?.input), `${command.slice(0, 4).join(' ')} failed`)),
  // The suite's own are loaded before (hostImage.ts); a published one is fetched when a pod first needs it.
  imageHere: () => Promise.resolve(null),
  giveImage: () => Promise.resolve(),
  script: (text: string, args: readonly string[] = []) =>
    Promise.resolve(must(run(m, `cat > /tmp/host-script; sh -e /tmp/host-script ${args.map(a => `'${a}'`).join(' ')}`, text), 'The host service\'s script failed')),
}) as unknown as HostMachine

/** Stops a machine as a power cut does: nothing on it is told. */
export function powerCut(m: Machine): void {
  const r = spawnSync('limactl', ['stop', '--force', m.name], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${m.name} was not stopped:\n${r.stderr}`)
}
export const powerOn = (m: Machine): void => { start(MACHINES.find(x => x.name === m.name)!) }
