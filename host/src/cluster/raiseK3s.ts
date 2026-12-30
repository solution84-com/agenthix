/**
 * K3s on this machine brought to the version this host service was released with. K3s can't be put back to an older
 * version over what a newer one wrote, so a copy of what it holds is kept until the new one runs, and is put back when
 * it doesn't. What runs in the cluster goes on meanwhile.
 */
import type { Context } from '../service/context'
import { installationOf } from '../state/installation'
import type { Machine } from './machine'
import { K3S } from './pins'

const KEPT = '/var/lib/rancher/k3s/agenthix-before'
const UNITS = '/etc/systemd/system'

export async function k3sVersion(machine: Machine): Promise<string | null> {
  const said = await machine.script('command -v k3s >/dev/null 2>&1 && k3s --version || true')
  return /^k3s version (\S+)/m.exec(said)?.[1] ?? null
}

/** Whole before it counts: a copy a power cut left half made is never put back. */
const KEEP = `
kept=$1; units=$2; service=$3
rm -rf "$kept.new"; install -d -m 0700 "$kept.new"
systemctl stop "$service"
cp -a /usr/local/bin/k3s "$kept.new/k3s"
cp -a "$units/$service.service" "$units/$service.service.env" "$kept.new/"
[ ! -d /var/lib/rancher/k3s/server/db ] || cp -a /var/lib/rancher/k3s/server/db "$kept.new/db"
sync; mv "$kept.new" "$kept"`

/** The copy stays until what it held is back and on the disk, so that this can be done again after a cut anywhere in it. */
const PUT_BACK = `
kept=$1; units=$2; service=$3
[ -d "$kept" ] || { systemctl start "$service"; exit; }
systemctl stop "$service" || :
cp -a "$kept/k3s" /usr/local/bin/k3s.new; mv /usr/local/bin/k3s.new /usr/local/bin/k3s
cp -a "$kept/$service.service" "$kept/$service.service.env" "$units/"
db=/var/lib/rancher/k3s/server/db
if [ -d "$kept/db" ]; then rm -rf "$db.new"; cp -a "$kept/db" "$db.new"; rm -rf "$db"; mv "$db.new" "$db"; fi
sync; systemctl daemon-reload; systemctl start "$service"
rm -rf "$kept.old"; mv "$kept" "$kept.old"; rm -rf "$kept.old"`

const MINUTES = 60_000

/** After a cut anywhere in `raiseK3s`: the older one is put back from its copy if there is one, and K3s is started. */
export async function settleK3s(machine: Machine, service: 'k3s' | 'k3s-agent'): Promise<void> {
  await machine.script(PUT_BACK, [KEPT, UNITS, service], { timeoutMs: 10 * MINUTES })
}

/** Only where it doesn't run, which a machine that came back from such a cut can't find out from the cluster. */
export async function settleIfStopped(machine: Machine, service: 'k3s' | 'k3s-agent'): Promise<void> {
  if ((await machine.script('systemctl -q is-active "$1" || echo stopped', [service])).trim()) await settleK3s(machine, service)
}

/** The same, where a change here was cut short: without K3s nothing of the Site can be stopped, started or put back. */
export async function settleHere(ctx: Pick<Context, 'state' | 'machineItself'>): Promise<void> {
  if (ctx.machineItself && installationOf(ctx.state).cluster) await settleK3s(ctx.machineItself, 'k3s')
}

/** `install` sets this host service's own K3s up, as at an install: with nothing to change, it changes nothing. */
export async function raiseK3s(machine: Machine, service: 'k3s' | 'k3s-agent', install: () => Promise<void>): Promise<void> {
  if ((await machine.script('[ ! -d "$1" ] || echo kept', [KEPT])).trim()) await settleK3s(machine, service)
  const from = await k3sVersion(machine)
  if (from === K3S.version) return install()
  const about = [KEPT, UNITS, service]
  try {
    await machine.script(KEEP, about, { timeoutMs: 10 * MINUTES })
    await install()
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    await settleK3s(machine, service).catch((back: unknown) => {
      throw new Error(`K3s ${K3S.version} did not start (${why}), and ${from ?? 'the one before'} could not be put back: ${back instanceof Error ? back.message : String(back)}`)
    })
    throw new Error(`K3s ${K3S.version} did not start, so ${from ?? 'the one before'} runs again: ${why}`)
  }
  // Renamed first: half a copy is never put back.
  await machine.script('rm -rf "$1.old"; mv "$1" "$1.old"; rm -rf "$1.old"', [KEPT])
}
