#!/usr/bin/env node
// The machine every install test's machines are copied from. It has what they would otherwise each download while the test
// runs: Docker, the database's image, and the K3s and KubeVirt this checkout is fixed to. Made once, before the test, and again
// when one of those changes; it is kept, stopped.
//
//   node scripts/cluster/base.mjs    makes it, unless it is there. 2 GB of memory while it does; how long depends on the network
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { KUBEVIRT, K3S } from '../../host/src/cluster/pins.ts'
import { POSTGRES_IMAGE } from '../../host/src/images/published.ts'
import { download } from './downloads.mjs'
import { deleteWhenThisEnds } from './leaveNothing.mjs'
import * as machines from './machines.mjs'
import { OLDER } from './olderPins.mjs'

const KEPT = '/var/lib/install-test-base'
const DATABASE = 'install-test-base/database:kept'
const OPERATOR = 'kubevirt-operator.yaml'
/** Those a Site's machine runs; KubeVirt's two for exporting disks are never started. */
const RUN = ['VIRT_OPERATOR_IMAGE', 'VIRT_API_IMAGE', 'VIRT_CONTROLLER_IMAGE', 'VIRT_HANDLER_IMAGE', 'VIRT_LAUNCHER_IMAGE'].map(k => KUBEVIRT.images[k])
/** Part of its name, so that a change below makes another. */
const LAYOUT = 1

const key = createHash('sha256').update(JSON.stringify([LAYOUT, machines.CURRENT, K3S, OLDER, KUBEVIRT, POSTGRES_IMAGE])).digest('hex').slice(0, 8)
export const BASE = `${machines.BASES}${key}`

/** For a test, before it makes a machine: nothing is downloaded while one runs. */
export function refuseWithoutBase() {
  if (machines.list()[BASE] !== 'Stopped') throw new Error('The machine the test copies is not there, or not finished. Make it first: node scripts/cluster/base.mjs')
}

const k3sFiles = (pins, arch) => {
  const from = `https://github.com/k3s-io/k3s/releases/download/${encodeURIComponent(pins.version)}`
  return [
    ['k3s', `${from}/${arch === 'arm64' ? 'k3s-arm64' : 'k3s'}`, pins[arch].binary],
    ['images.tar.zst', `${from}/k3s-airgap-images-${arch}.tar.zst`, pins[arch].images],
    ['install.sh', `https://raw.githubusercontent.com/k3s-io/k3s/${encodeURIComponent(pins.version)}/install.sh`, pins.installScript],
  ]
}

/** Puts what a copy of it has where the host service looks before it downloads, and Docker's name back on the database's image, which an uninstall takes off. */
export function useKept(name, state, { older = false, computers = false } = {}) {
  machines.sh(name, `systemctl start docker
    install -d -m 0700 ${state} ${state}/cluster ${state}/cluster/downloads
    cp ${KEPT}/${older ? 'older' : 'k3s'}/* ${KEPT}/${OPERATOR} ${state}/cluster/downloads/
    docker tag ${DATABASE} ${POSTGRES_IMAGE.split('@')[0]}
    ${computers ? `install -d /var/lib/rancher/k3s/agent/images && ln -f ${KEPT}/kubevirt.tar /var/lib/rancher/k3s/agent/images/kubevirt.tar` : 'true'}`)
}

async function make() {
  const all = machines.list()
  if (all[BASE] === 'Stopped') return console.log(`[base] ${BASE} is there`)
  const say = line => console.log(`[base] ${line}`)
  for (const old of Object.keys(all).filter(n => n.startsWith(machines.BASES))) { say(`${old} goes`); machines.remove(old) }
  // Under another name until it is whole, so that one cut short is never copied.
  const name = `${machines.BASES}making`
  await deleteWhenThisEnds([name])
  try {
    machines.start({ name, cpus: 2, memory: '2GiB', disk: '30GiB', nested: true })
    const on = script => machines.sh(name, script)
    say('Docker')
    on('apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io 2>&1')
    say("the database's image")
    on(`docker pull -q ${POSTGRES_IMAGE} && docker tag ${POSTGRES_IMAGE} ${DATABASE}`)
    const arch = on('uname -m') === 'aarch64' ? 'arm64' : 'amd64'
    say('K3s, the one before it, and KubeVirt')
    for (const [folder, pins] of [['k3s', K3S], ['older', OLDER]]) {
      for (const [file, url, checksum] of k3sFiles(pins, arch)) machines.copyTo(name, await download(url, checksum), `${KEPT}/${folder}/${file}`)
    }
    machines.copyTo(name, await download(`https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT.version}/${OPERATOR}`, KUBEVIRT.manifests[OPERATOR]), `${KEPT}/${OPERATOR}`)
    // By content alone, as Kubernetes looks one up that is named by both its version and its content.
    const images = RUN.map(ref => ref.replace(/:[^/:@]+@/, '@'))
    for (const ref of images) { say(ref); on(`ctr -n base images pull --platform linux/${arch} ${ref} >/dev/null`) }
    on(`ctr -n base images export --platform linux/${arch} ${KEPT}/kubevirt.tar ${images.join(' ')} && ctr -n base images rm ${images.join(' ')} >/dev/null`)
    // Each copy makes its own.
    on('systemctl stop docker docker.socket; rm -f /var/lib/docker/engine-id; truncate -s 0 /etc/machine-id; apt-get clean')
    machines.stop(name)
    machines.rename(name, BASE)
  } catch (err) {
    if (machines.list()[name]) machines.remove(name)
    throw err
  }
  say(`${BASE} is ready`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await make()
