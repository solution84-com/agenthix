/** Starts K3s without some of the settings a Site's machines give it, to prove what depends on them. */
import { DISK_FULL_PERCENT } from '@agenthix/core'
import { kubeletSettings } from '../../../host/src/cluster/k3s'
import { first, kubectl, machines, must, run, until, type Machine } from './cluster'

const unitOf = (m: Machine) => `/etc/systemd/system/${m.name === first.name ? 'k3s' : 'k3s-agent'}.service`

/** Every machine's K3s with the settings that begin with `flag` (such as `--kubelet-arg=`), or without them. */
export async function k3sSettings(flag: string, on: boolean): Promise<void> {
  const restarted: Restarted[] = []
  for (const m of machines) {
    const unit = unitOf(m)
    const kept = `${unit}.with-settings`
    restarted.push(restart(m, on
      ? `if [ -f ${kept} ]; then mv ${kept} ${unit}; ${RESTART}; fi`
      : `if [ ! -f ${kept} ]; then cp ${unit} ${kept}; sed -i '/${flag}/d' ${unit}; ${RESTART}; fi`))
  }
  await ready(restarted)
}

/** A machine's K3s with its file of settings, or without it. */
export async function kubeletFile(on: boolean, machine = first): Promise<void> {
  const { file } = kubeletSettings(DISK_FULL_PERCENT)
  const [from, to] = on ? [`/root/kubelet-settings`, file] : [file, `/root/kubelet-settings`]
  await ready([restart(machine, `if [ -f ${from} ]; then mv ${from} ${to}; ${RESTART}; fi`)])
}

/** When a machine's K3s was restarted, by that machine's clock; nothing where there was no need to. */
type Restarted = { name: string; at?: number }
const RESTART = 'systemctl daemon-reload; date +restarted:%s; systemctl restart "$UNIT"'
function restart(m: Machine, script: string): Restarted {
  const at = /restarted:(\d+)/.exec(must(run(m, `UNIT=$(basename ${unitOf(m)}); ${script}`), 'K3s did not restart'))?.[1]
  return { name: m.name, at: at ? Number(at) : undefined }
}

/** Ready, as each machine said it since its restart: until then the API still has what it said before. */
async function ready(restarted: Restarted[]): Promise<void> {
  await until('the machines to be ready', 120, () => restarted.every(({ name, at }) => {
    const said = kubectl(['get', 'node', name, '-o', 'jsonpath={range .status.conditions[?(@.type=="Ready")]}{.status} {.lastHeartbeatTime}{end}'])
    const [status, when] = said.out.split(' ')
    return said.ok && status === 'True' && (!at || Date.parse(when!) / 1000 > at)
  }))
}
