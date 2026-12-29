// The test cluster's machines: Lima virtual machines on a Mac with nested virtualisation, so KubeVirt can start a
// virtual machine inside them. Each is Ubuntu 26.04 (Linux 7.0; a Site needs 6.12), fixed by its image's digest.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chosenFolder } from './downloads.mjs'

const RELEASES = 'https://cloud-images.ubuntu.com/releases'
const image = (codename, release, version, arch, digest) =>
  ({ location: `${RELEASES}/${codename}/release-${release}/ubuntu-${version}-server-cloudimg-${arch === 'aarch64' ? 'arm64' : 'amd64'}.img`, arch, digest })

/** The system every machine of the cluster runs. */
export const CURRENT = [
  image('resolute', '20261016', '26.04', 'aarch64', 'sha256:8eb876c2ccc4b6ff89e4a65d511815923b285e04503ba465809bf587f763da24'),
  image('resolute', '20261016', '26.04', 'x86_64', 'sha256:5645d0318ad21f643ebb1ac4567514620e9893380b07b0201fda163baa5b7eb5'),
]

const OLD = [
  image('noble', '20261213', '24.04', 'aarch64', 'sha256:ea34206e23c020547e9545654f3ac9369bfd6e02b5d29e0686b143a14cbe73a7'),
  image('noble', '20261213', '24.04', 'x86_64', 'sha256:ce8aacfc51dca2628edf87901336f21d0443bb9961d8523e727f33d76c2c77e2'),
]

export const PREFIX = process.env.TEST_CLUSTER_NAME || 'agenthix-cluster'

/** What the machine that others are copied from is called, and one being made (base.mjs). */
export const BASES = `${PREFIX}-base-`

/** TEST_CLUSTER_MACHINES=1 makes a cluster of the first alone; what needs a second is then left out of the suite. */
export const MACHINES = [
  { name: `${PREFIX}-1`, role: 'server', cpus: 4, memory: '8GiB', disk: '40GiB', nested: true },
  { name: `${PREFIX}-2`, role: 'agent', cpus: 2, memory: '3GiB', disk: '30GiB', nested: true },
].slice(0, Number(process.env.TEST_CLUSTER_MACHINES) || 2)

/** A machine of an older system (Ubuntu 24.04, Linux 6.8), which a Site refuses. The suite makes and deletes it. */
export const OLD_MACHINE = {
  name: `${PREFIX}-old`, cpus: 1, memory: '1GiB', disk: '5GiB', nested: false,
  images: OLD,
}

/**
 * The system for this computer's processor, downloaded here and given to Lima as a file: Lima keeps what it downloads
 * itself in a folder that can't be chosen on a Mac. In a process of its own, so that starting a machine stays one call.
 */
function systemOf({ images = CURRENT }) {
  const wanted = images.find(i => i.arch === (os.arch() === 'arm64' ? 'aarch64' : 'x86_64'))
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('downloads.mjs', import.meta.url)), wanted.location, wanted.digest.replace('sha256:', '')], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`The system for a machine was not downloaded: ${r.stderr.trim()}`)
  return [{ ...wanted, location: r.stdout.trim() }]
}

const template = m => JSON.stringify({
  vmType: 'vz',
  nestedVirtualization: m.nested,
  images: systemOf(m),
  cpus: m.cpus,
  memory: m.memory,
  disk: m.disk,
  mounts: [],
  containerd: { system: false, user: false },
  networks: [{ lima: 'user-v2' }],
  // Nothing in a machine is forwarded to the Mac: the suite reaches everything through `limactl shell`.
  portForwards: [{ guestPortRange: [1, 65535], proto: 'any', ignore: true }],
  // Lima's own note for 26.04: waiting for its network card at first boot would hold the start up for two minutes.
  param: { internal_netplanOptional: 'true' },
})

function limactl(args, options = {}) {
  // Lima would make a folder that is missing, and start with no machines.
  chosenFolder('LIMA_HOME')
  const r = spawnSync('limactl', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options })
  if (r.error) throw new Error(`limactl did not start (${r.error.message}). Install Lima 2.3 or later: brew install lima`)
  return r
}

/** Our machines, by name, with Lima's state for each. */
export function list() {
  const r = limactl(['list', '--format', '{{.Name}} {{.Status}}'])
  return Object.fromEntries(r.stdout.trim().split('\n').filter(Boolean).map(l => l.split(' ')).filter(([n]) => n.startsWith(`${PREFIX}-`)))
}

/**
 * Kernel settings without which a virtual machine inside one of these stops at a random point of its start, one
 * processor at 100% (Linux 7.0 in a virtual machine on Apple silicon). They make KVM handle the inner machine's use
 * of the interrupt controller itself.
 */
const INTERRUPT_TRAPS = ['group0', 'group1', 'common'].map(g => `kvm-arm.vgic_v3_${g}_trap=1`)

/** Gives a machine that holds virtual machines those settings, and restarts it if it was started without them. */
function trapInterrupts({ name }) {
  if (sh(name, 'uname -m') !== 'aarch64') return
  const missing = () => { const line = sh(name, 'cat /proc/cmdline').split(' '); return INTERRUPT_TRAPS.some(t => !line.includes(t)) }
  if (!missing()) return
  sh(name, 'cat > /etc/default/grub.d/90-nested-machines.cfg && update-grub 2>&1',
    { input: `GRUB_CMDLINE_LINUX_DEFAULT="$GRUB_CMDLINE_LINUX_DEFAULT ${INTERRUPT_TRAPS.join(' ')}"\n` })
  stop(name)
  const r = limactl(['start', '--tty=false', name])
  if (r.status !== 0) throw new Error(`${name} did not start again:\n${r.stderr.slice(-2000)}`)
  if (missing()) throw new Error(`${name} started without ${INTERRUPT_TRAPS.join(' ')}`)
}

export function start(machine) {
  if (list()[machine.name] !== 'Running') boot(machine)
  if (machine.nested) trapInterrupts(machine)
}

function boot(machine) {
  const state = list()[machine.name]
  let args = ['start', '--tty=false', machine.name]
  if (!state && machine.copyOf) {
    const r = limactl(['clone', '--tty=false', machine.copyOf, machine.name, `--cpus=${machine.cpus}`, `--memory=${parseInt(machine.memory, 10)}`, `--disk=${parseInt(machine.disk, 10)}`, `--nested-virt=${machine.nested}`])
    if (r.status !== 0) throw new Error(`${machine.name} was not copied from ${machine.copyOf}:\n${r.stderr.slice(-2000)}`)
  } else if (!state) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-machine-')), 'machine.yaml')
    fs.writeFileSync(file, template(machine))
    args = ['start', '--tty=false', `--name=${machine.name}`, file]
  }
  const r = limactl(args)
  if (r.status !== 0) throw new Error(`${machine.name} did not start:\n${r.stderr.slice(-2000)}`)
}

export function rename(name, to) {
  const r = limactl(['rename', '--tty=false', name, to])
  if (r.status !== 0) throw new Error(`${name} did not become ${to}:\n${r.stderr.slice(-2000)}`)
}

export function stop(name) {
  limactl(['stop', name])
}

/** As when it loses its power: nothing on it is told. */
export function powerCut(name) {
  const r = limactl(['stop', '--force', name])
  if (r.status !== 0) throw new Error(`${name} was not stopped:\n${r.stderr}`)
}

export function remove(name) {
  if (!name.startsWith(`${PREFIX}-`)) throw new Error(`${name} is not a machine of the test cluster`)
  const r = limactl(['delete', '--force', name])
  if (r.status !== 0) throw new Error(`${name} was not deleted:\n${r.stderr.slice(-2000)}`)
}

/**
 * Runs a script as root on a machine; what it printed, or an error with it.
 * @param {string} name
 * @param {string} script
 * @param {{ input?: string, allowFail?: boolean }} [options]
 * @returns {string}
 */
export function sh(name, script, { input, allowFail = false } = {}) {
  const r = limactl(['shell', '--workdir', '/', name, 'sudo', 'bash', '-c', script], { input })
  if (r.status !== 0 && !allowFail) throw new Error(`On ${name}: ${script.slice(0, 200)}\n${r.stdout.slice(-1500)}${r.stderr.slice(-1500)}`)
  return r.stdout.trim()
}

export function copyTo(name, file, to) {
  const r = limactl(['copy', file, `${name}:/tmp/${path.basename(to)}`])
  if (r.status !== 0) throw new Error(`${file} was not copied to ${name}:\n${r.stderr}`)
  sh(name, `install -D -m 0755 -o root -g root /tmp/${path.basename(to)} ${to} && rm /tmp/${path.basename(to)}`)
}

export function copyFrom(name, file, to) {
  const at = `/tmp/${path.basename(file)}`
  sh(name, `install -m 0644 '${file}' '${at}'`)
  const r = limactl(['copy', `${name}:${at}`, to])
  if (r.status !== 0) throw new Error(`${file} was not copied from ${name}:\n${r.stderr}`)
}

/** A folder's contents, by way of this computer. */
export function copyBetween(from, folder, to, into) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-copy-')), 'folder.tar')
  const packed = '/tmp/folder-out.tar'
  try {
    sh(from, `tar -C '${folder}' -cf ${packed} . && chmod 644 ${packed}`)
    const r = limactl(['copy', `${from}:${packed}`, file])
    if (r.status !== 0) throw new Error(`${folder} was not copied from ${from}:\n${r.stderr}`)
    copyTo(to, file, '/var/lib/folder-in.tar')
    sh(to, `mkdir -p '${into}' && tar -C '${into}' -xf /var/lib/folder-in.tar && rm /var/lib/folder-in.tar`)
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true })
    sh(from, `rm -f ${packed}`)
  }
}

/** The address a machine has on the network it shares with the others. */
export function address(name) {
  // As the host service finds its own (host/src/cluster/installCluster.ts).
  const found = sh(name, "ip -4 route get 1.1.1.1 | sed -n 's/.* src \\([0-9.]*\\).*/\\1/p'")
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(found)) throw new Error(`${name} has no address on the machines' network`)
  return found
}
