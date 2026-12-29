#!/usr/bin/env node
// The test cluster: two Linux virtual machines on this Mac, run as one K3s cluster the way a Site's machines are
// (host/src/cluster/k3s.ts), with KubeVirt. tests/cluster proves the isolation rules on it.
//
//   node scripts/cluster/cluster.mjs up       makes the machines and the cluster, or starts what is there
//   node scripts/cluster/cluster.mjs stop     stops the machines and keeps them; `up` starts them again
//   node scripts/cluster/cluster.mjs down     deletes the machines
//   node scripts/cluster/cluster.mjs status
//
// It takes 11 GB of memory while it is up: nothing else that is large should run beside it.
import { DISK_FULL_PERCENT } from '../../core/src/cluster/overflow.ts'
import { ADDRESS_BLOCKS, CLUSTER_PORTS } from '../../core/src/ports/ports.ts'
import { KUBEVIRT_SETTINGS } from '../../host/src/cluster/kubevirt.ts'
import { KUBEVIRT, K3S } from '../../host/src/cluster/pins.ts'
import { agentArgs, JOINING_TAINT, kubeletSettings, serverArgs } from '../../host/src/cluster/k3s.ts'
import { download } from './downloads.mjs'
import * as machines from './machines.mjs'

const numbers = { pods: ADDRESS_BLOCKS.clusterPods, services: ADDRESS_BLOCKS.clusterServices, apiPort: CLUSTER_PORTS.kubernetesApi }
const log = line => console.log(`[cluster] ${line}`)
const [server, ...agents] = machines.MACHINES
const kubectl = (args, options) => machines.sh(server.name, `k3s kubectl ${args}`, options)

async function until(what, seconds, test) {
  const deadline = Date.now() + seconds * 1000
  for (;;) {
    if (test()) return
    if (Date.now() > deadline) throw new Error(`${what} within ${seconds} seconds`)
    await new Promise(r => setTimeout(r, 3000))
  }
}

async function installK3s(name, args, env = {}) {
  const { file, content } = kubeletSettings(DISK_FULL_PERCENT)
  // K3s reads it only as it starts, so one that is already running is started again when it changed.
  machines.sh(name, `install -d "$(dirname ${file})"; now=$(mktemp); cat > "$now"; if cmp -s "$now" ${file}; then rm "$now"; else install -m 0600 "$now" ${file}; rm "$now"; systemctl try-restart k3s k3s-agent 2>/dev/null || true; fi`, { input: content })
  const settings = Object.entries({ INSTALL_K3S_SKIP_DOWNLOAD: 'true', ...env }).map(([k, v]) => `${k}='${v}'`).join(' ')
  const start = `${settings} /opt/k3s/install.sh ${args.map(a => `'${a}'`).join(' ')}`
  const started = '/opt/k3s/started-with'
  if (machines.sh(name, 'ls /etc/systemd/system/k3s*.service 2>/dev/null || true')) {
    if (machines.sh(name, `cat ${started} 2>/dev/null || true`) === start) return
    log(`${name}: K3s started again, with other arguments`)
    machines.sh(name, `${start} 2>&1`)
    machines.sh(name, `cat > ${started}`, { input: start })
    return
  }
  const arch = machines.sh(name, 'uname -m') === 'aarch64' ? 'arm64' : 'amd64'
  const from = `https://github.com/k3s-io/k3s/releases/download/${encodeURIComponent(K3S.version)}`
  machines.copyTo(name, await download(`${from}/${arch === 'arm64' ? 'k3s-arm64' : 'k3s'}`, K3S[arch].binary), '/usr/local/bin/k3s')
  machines.copyTo(name, await download(`${from}/k3s-airgap-images-${arch}.tar.zst`, K3S[arch].images), '/var/lib/rancher/k3s/agent/images/k3s-airgap-images.tar.zst')
  machines.copyTo(name, await download(`https://raw.githubusercontent.com/k3s-io/k3s/${encodeURIComponent(K3S.version)}/install.sh`, K3S.installScript), '/opt/k3s/install.sh')
  machines.sh(name, `${start} 2>&1`)
  machines.sh(name, `cat > ${started}`, { input: start })
}

const TRIAL_MACHINE = {
  apiVersion: 'kubevirt.io/v1', kind: 'VirtualMachineInstance', metadata: { namespace: 'default', name: 'trial' },
  spec: { domain: { memory: { guest: '64Mi' }, devices: {} } },
}

async function installKubeVirt() {
  if (!kubectl('get namespace kubevirt --ignore-not-found -o name')) {
    const from = `https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT.version}`
    machines.copyTo(server.name, await download(`${from}/kubevirt-operator.yaml`, KUBEVIRT.manifests['kubevirt-operator.yaml']), '/opt/kubevirt/operator.yaml')
    kubectl('create -f /opt/kubevirt/operator.yaml')
    const images = Object.entries(KUBEVIRT.images).map(([k, v]) => `${k}=${v}`).join(' ')
    kubectl(`-n kubevirt set env deployment/virt-operator ${images}`)
    kubectl(`-n kubevirt set image deployment/virt-operator virt-operator=${KUBEVIRT.images.VIRT_OPERATOR_IMAGE}`)
  }
  kubectl('apply -f -', { input: JSON.stringify(KUBEVIRT_SETTINGS) })
  await until('KubeVirt did not become available', 900, () => kubectl("-n kubevirt get kv kubevirt -o jsonpath='{.status.phase}'", { allowFail: true }) === 'Deployed')
  // After a restart it still says "Deployed" while its API does not answer yet, so a virtual machine is tried.
  await until('KubeVirt did not accept a virtual machine', 300, () =>
    kubectl('create --dry-run=server -f - 2>&1', { input: JSON.stringify(TRIAL_MACHINE), allowFail: true }).includes('created (server dry run)'))
}

const memoryOf = m => parseInt(m.memory, 10) * 1024 ** 3

async function up() {
  for (const m of machines.MACHINES) { log(`starting ${m.name}`); machines.start(m) }
  const at = Object.fromEntries(machines.MACHINES.map(m => [m.name, machines.address(m.name)]))
  await installK3s(server.name, serverArgs({ name: server.name, address: at[server.name], memoryBytes: memoryOf(server) }, numbers))
  const token = machines.sh(server.name, 'cat /var/lib/rancher/k3s/server/node-token')
  for (const m of agents) {
    machines.sh(m.name, 'install -d -m 0700 /etc/k3s && umask 077 && cat > /etc/k3s/token', { input: token })
    await installK3s(m.name, agentArgs({ name: m.name, address: at[m.name], memoryBytes: memoryOf(m) }, { address: at[server.name], apiPort: numbers.apiPort }, '/etc/k3s/token'))
  }
  await until('Every machine did not become ready', 300, () => {
    const ready = kubectl("get nodes -o jsonpath='{range .items[*]}{.status.conditions[?(@.type==\"Ready\")].status}{\"\\n\"}{end}'", { allowFail: true }).split('\n')
    return ready.length === machines.MACHINES.length && ready.every(r => r === 'True')
  })
  // The host service lifts this once a machine that joins has the Site's images; here nothing waits for them.
  for (const m of agents) kubectl(`taint nodes ${m.name} ${JOINING_TAINT}-`, { allowFail: true })
  log('K3s is up')
  // As the host service marks a machine that may run Computers.
  for (const m of machines.MACHINES) kubectl(`label node ${m.name} agenthix.io/computers=on --overwrite`)
  await installKubeVirt()
  log(`KubeVirt is up. ${kubectl('get nodes --no-headers')}`)
}

// The machine the install tests copy is not the cluster's (base.mjs).
const there = () => Object.keys(machines.list()).filter(n => !n.startsWith(machines.BASES))
const [command] = process.argv.slice(2)
if (command === 'up') await up()
else if (command === 'stop') for (const n of there()) machines.stop(n)
else if (command === 'down') for (const n of there()) machines.remove(n)
else if (command === 'status') console.log(Object.entries(machines.list()).map(([n, s]) => `${n} ${s}`).join('\n') || 'No machines')
else { console.error('usage: node scripts/cluster/cluster.mjs up | stop | down | status'); process.exit(2) }
