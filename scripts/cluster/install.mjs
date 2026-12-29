#!/usr/bin/env node
// Installs hq and its Site on a new Linux machine the way a person does, from this checkout's images: Docker for hq, a
// K3s cluster of one for the Site (ADR-0240). It proves the host service can set up a machine it has never seen.
// Then it checks what the Site's account is refused, that an agent answers from the cluster, that a restart of the machine brings everything back, that a
// backup is taken, and that an uninstall leaves nothing (`--keep` leaves the machine as installed; INSTALL_TEST_KEEP=1 keeps the machines of a run that failed).
//
//   scripts/images/start-test-all.sh host site-server agent executor     builds what a Site is made of
//   node scripts/cluster/base.mjs                                        the machine its machines are copied from: all the downloads are there
//   node scripts/cluster/install.mjs [--keep] [--two | --from-older-k3s | --first-lost | --from-mac | --computers | --computer-leaves] [--download]
//
// `--two` adds a second machine to the Site from the Fleet Console and takes it out again (second.mjs): 3 GB more, and `hq-server` and `console` built too.
//
// `--from-older-k3s` installs two machines with an older K3s and upgrades them, and ends there (older.mjs).
// `--first-lost` loses the first of two machines and brings the Site back on a new one, and ends there (firstLost.mjs).
// `--computers` follows a project's secrets from the Vault's switch to a command on a real Computer, and ends there. It needs
// 12 GB, a computer with nested virtualisation, and `computer`, `hq-server`, `hq-web` and `relay` built too.
// `--computer-leaves` takes out the second of two machines while a Computer runs on it, and ends there (computerLeaves.mjs). It
// needs 13 GB, and the same as `--computers` otherwise.
// `--download` copies nothing: its machines are new ones that download everything themselves, as a person's does. Once for each
// release, so that an address that stopped working is found here and not on somebody's server.
// `--from-mac` installs in Docker, as on a Mac, moves that to a new Linux machine by backup and restore, and ends there (fromMac.mjs).
// `--export-to <folder>` ends it at the backup, and `--restore-from <folder>` begins there, on a machine with another address or processor.
//
// Those named are always this checkout's: one of other content is refused. hq's may be any built here (this checkout's by name,
// else `agenthix-<part>:latest`). It takes 5 GB of memory while it runs.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { testImage } from '../images/tag.mjs'
import { BASE, refuseWithoutBase, useKept } from './base.mjs'
import { firstMachineLost } from './firstLost.mjs'
import { macToLinux } from './fromMac.mjs'
import { computerLeaves } from './computerLeaves.mjs'
import { deleteWhenThisEnds } from './leaveNothing.mjs'
import * as machines from './machines.mjs'
import { olderHostImage, upgradeFromOlder } from './older.mjs'
import { secondMachine } from './second.mjs'
import { browse, walk } from './walk.mjs'

const older = process.argv.includes('--from-older-k3s')
const firstLost = process.argv.includes('--first-lost')
const fromMac = process.argv.includes('--from-mac')
const leaves = process.argv.includes('--computer-leaves')
const computers = leaves || process.argv.includes('--computers')
const option = name => process.argv.includes(name) ? path.resolve(process.argv[process.argv.indexOf(name) + 1]) : undefined
const two = older || firstLost || leaves || process.argv.includes('--two')
const OURS = ['host', 'site-server', 'agent', 'executor', ...(two || fromMac ? ['hq-server', 'console'] : []), ...(computers ? ['computer', 'hq-server', 'hq-web', 'relay', 'console'] : [])].filter((p, i, all) => all.indexOf(p) === i)
/** What a machine is copied from; none for one that starts with nothing. */
const copyOf = process.argv.includes('--download') ? undefined : BASE
const PARTS = [...new Set([...OURS, 'hq-server', 'hq-web', 'relay', 'console'])]
const TAG = 'install-test'
const STATE = '/root/.agenthix'
const PORT = 7800
const name = `${machines.PREFIX}-install`
const MACHINE = { name, cpus: 4, memory: computers && !leaves ? '12GiB' : '5GiB', disk: computers && !leaves ? '60GiB' : '40GiB', nested: computers && !leaves, copyOf }
const SECOND = { name: `${machines.PREFIX}-install-2`, cpus: leaves ? 4 : 2, memory: leaves ? '8GiB' : '3GiB', disk: leaves ? '40GiB' : '30GiB', nested: true, copyOf }
/** Off the second machine, for the last step: the first machine's backup that it kept. */
const COPY = '/root/kept-copy'
const keep = process.argv.includes('--keep')
const say = line => console.log(`[install] ${line}`)
const sh = (script, options) => machines.sh(name, script, options)
const agenthix = (args, options) => sh(`docker exec agenthix-host agenthix ${args}`, options)

const has = ref => { try { return execFileSync('docker', ['image', 'inspect', '-f', '{{.Id}}', ref], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const keys = JSON.parse(execFileSync('node', ['scripts/images/keys.mjs', '--worktree', '--json'], { encoding: 'utf8', cwd: path.join(import.meta.dirname, '../..') }))
/** A part's image of this checkout's content, whatever name it has. */
const ofThisCheckout = part => docker('image', 'ls', '--filter', `label=content-key=${keys[part]}`, '--format', '{{.Repository}}:{{.Tag}}').split('\n').find(n => n && !n.includes('<none>'))

/** Before a machine is made: an image left from other code would pass for this checkout's. */
function refuseOldImages() {
  const old = OURS.filter(part => !ofThisCheckout(part))
  if (old.length) throw new Error(`Not built from this checkout: ${old.join(', ')}. Run scripts/images/start-test-all.sh ${old.join(' ')}`)
}

function loadImages(name, parts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-install-'))
  try {
    for (const part of parts) {
      // Built on the machine itself, as for a processor that is not this computer's.
      if (machines.sh(name, `docker image inspect ${testImage(part)} >/dev/null 2>&1 && for t in ${TAG} latest; do docker tag ${testImage(part)} agenthix-${part}:$t; done && echo there || true`) === 'there') continue
      const from = ofThisCheckout(part) ?? [testImage(part), `agenthix-${part}:latest`].find(has)
      if (!from) throw new Error(`No image of ${part} was built here: scripts/images/start-test-all.sh ${part}`)
      const mark = `/var/lib/install-test/${part}`
      if (machines.sh(name, `cat ${mark} 2>/dev/null || true`) === has(from)) continue
      const file = path.join(dir, `${part}.tar`)
      execFileSync('docker', ['save', '-o', file, from])
      machines.copyTo(name, file, '/var/lib/install-test/image.tar')
      fs.rmSync(file)
      machines.sh(name, `docker load -q -i /var/lib/install-test/image.tar && rm /var/lib/install-test/image.tar && docker tag ${from} agenthix-${part}:${TAG} && docker tag ${from} agenthix-${part}:latest && echo -n ${has(from)} > ${mark}`)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Docker, this checkout's images of `parts`, and the host service: what a person has before `agenthix install` or `console connect`. */
async function prepare(name, parts, asMac = false) {
  const on = (script, options) => machines.sh(name, script, options)
  say(`${name}: Docker, images and the host service`)
  if (copyOf) useKept(name, STATE, { older, computers: two || computers })
  else on('command -v docker >/dev/null || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io 2>&1; }')
  if (asMac) machines.sh(name, 'cat > /root/as-mac.sh; bash /root/as-mac.sh; rm /root/as-mac.sh', { input: fs.readFileSync(path.join(import.meta.dirname, '../install-test/dockers-own-machine.sh'), 'utf8') })
  loadImages(name, parts)
  const image = `agenthix-host:${older ? 'older' : TAG}`
  if (older) olderHostImage(name, `agenthix-host:${TAG}`, image)
  on(`docker rm -f agenthix-host >/dev/null 2>&1; docker run -d --name agenthix-host --restart unless-stopped \
    -v /var/run/docker.sock:/var/run/docker.sock -v ${STATE}:/state -v agenthix-host-figures:/run/host-figures -e TZ=UTC \
    --network host --cap-add NET_ADMIN --label com.docker.compose.project=agenthix-host ${image}`)
  await until('The host service answering', 60, () => on('docker exec agenthix-host agenthix status >/dev/null 2>&1 && echo yes', { allowFail: true }) === 'yes')
}

async function until(what, seconds, test) {
  for (const end = Date.now() + seconds * 1000; ;) {
    if (test()) return
    if (Date.now() > end) throw new Error(`${what} did not happen within ${seconds} seconds`)
    await new Promise(r => setTimeout(r, 3000))
  }
}

const connected = () => until('The site connecting to HQ', 240, () => /Site [^\n]*\n\s*Connected to HQ/.test(agenthix('status', { allowFail: true })))

/** What a cluster puts on a machine, by what of it is still here. */
const CLUSTER_LEFT = `
nft list tables | grep agenthix_cluster
for f in /usr/local/bin/k3s /etc/rancher/k3s /var/lib/rancher/k3s /var/lib/kubelet /etc/systemd/system/k3s.service /var/lib/agenthix-signing-check; do [ -e $f ] && echo "file $f"; done
ip -o link | grep -oE '(cni0|flannel[^:@]*)'
true`

/** Everything an uninstall must have taken, by what of it is still here. */
const LEFT = `
docker ps -a --format 'container {{.Names}}' | grep agenthix
docker volume ls --format 'volume {{.Name}}' | grep agenthix
docker network ls --format 'network {{.Name}}' | grep agenthix
nft list tables | grep agenthix
${CLUSTER_LEFT}
ls -A ${STATE} 2>/dev/null
true`

/**
 * What the Site's account may not do in the two namespaces that hold the Site and its database, or read anywhere. Asked
 * as that account, with the same request made as an administrator, so a request that is refused for another reason fails.
 */
function checkRights() {
  const pod = ns => JSON.stringify({ apiVersion: 'v1', kind: 'Pod', metadata: { name: 'extra', namespace: ns }, spec: {
    automountServiceAccountToken: false, securityContext: { runAsNonRoot: true, runAsUser: 1001, seccompProfile: { type: 'RuntimeDefault' } },
    containers: [{ name: 'extra', image: 'extra', securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: ['ALL'] } } }] } })
  const as = '--as=system:serviceaccount:agenthix-site:agenthix-site'
  const ask = (args, input) => sh(`k3s kubectl ${args} 2>&1 && echo ALLOWED || true`, { input })
  for (const ns of ['agenthix-site', 'agenthix-site-db']) {
    for (const [what, args, input] of [
      ['start a pod in', 'create --dry-run=server -f -', pod(ns)],
      // By the pod's own name: the account may not read deployments, which would refuse it for the wrong reason.
      ['run a command in', `exec -n ${ns} ${sh(`k3s kubectl get pods -n ${ns} -o name | head -1`)} -- true`],
      ['delete the pods of', `delete pod --all --dry-run=server -n ${ns}`],
      ['delete', `delete namespace ${ns} --dry-run=server`],
      ['read the secrets of', `get secrets -n ${ns}`],
    ]) {
      if (!/ALLOWED$/.test(ask(args, input))) throw new Error(`Not even an administrator may ${what} ${ns}, so this proves nothing: ${ask(args, input)}`)
      const asSite = ask(`${as} ${args}`, input)
      if (/ALLOWED$/.test(asSite)) throw new Error(`The Site's account may ${what} ${ns}`)
      console.log(`refused: ${what} ${ns}: ${asSite.split('\n')[0].slice(0, 160)}`)
    }
  }
}

const SECOND_PARTS = ['host', 'site-server', 'agent', 'executor', ...(leaves ? ['computer'] : [])]
const NEXT = `${TAG}-next`
async function upgrade() {
  say('an upgrade to other images of the same content')
  sh(`for p in ${PARTS.join(' ')}; do printf 'FROM agenthix-%s:${TAG}\nLABEL install-test=next\n' $p | docker build -q -t agenthix-$p:${NEXT} - ; done`)
  const before = sh("k3s kubectl get pods -n agenthix-site -o jsonpath='{.items[0].metadata.annotations}'")
  console.log(agenthix(`hq upgrade --image-tag ${NEXT} --yes`))
  await connected()
  if (sh("k3s kubectl get pods -n agenthix-site -o jsonpath='{.items[0].metadata.annotations}'") === before) throw new Error('The upgrade left the old site running')
}

/** What a person does with an installation, until it is gone from the machine and back. */
async function everythingElse() {
  say('a restart of the machine')
  machines.stop(name)
  machines.start(MACHINE)
  await connected()
  let recoveryKey
  if (two) {
    // A site is named after the machine it was made on, until it is renamed.
    recoveryKey = await secondMachine({ copy: COPY, hq: `http://${machines.address(name)}:${PORT}`, first: name, second: SECOND, site: sh('hostname'), console: 'http://127.0.0.1:7801', prepare: n => prepare(n, SECOND_PARTS), left: n => machines.sh(n, CLUSTER_LEFT) })
  }
  say('a backup, whose copy of the database is taken in the cluster')
  console.log(agenthix('backup'))
  await upgrade()
  if (!keep) {
    const typed = (args, ...lines) => console.log(sh(`docker exec -i agenthix-host agenthix ${args}`, { input: `${lines.join('\n')}\n` }))
    const address = `http://${machines.address(name)}:${PORT}`
    say('an erase, and back from its backup')
    typed('hq erase', address)
    // A development build restores with the images built here under no tag.
    sh(`for p in ${PARTS.join(' ')}; do docker tag agenthix-$p:${NEXT} agenthix-$p:latest; done`)
    typed('hq restore', 'yes')
    await connected()
    if (two && !agenthix('status').includes('Site Workshop')) throw new Error('The restored Site lost its name')
    say('uninstall')
    typed('hq erase', address)
    typed('uninstall', address, address, address)
    await until('The uninstall leaving nothing', 180, () => {
      const left = sh(LEFT)
      if (left) console.log(`left: ${left.split('\n').join('; ')}`)
      return !left
    })
    if (two) {
      say('everything, back from the hourly backup the second machine kept')
      sh('rm -rf /var/lib/install-test')
      await prepare(name, PARTS)
      typed(`restore --from ${COPY}`, '', recoveryKey, 'y')
      await connected()
      if (!agenthix('status').includes('Site Workshop')) throw new Error('What came back is not the renamed Site')
    }
  }
}

/** The first account and setup, a message an agent answers, and a task, in a browser. */
async function firstAccount() {
  const invite = agenthix('hq invite-admin').match(/https?:\/\/\S+\/invite\/\S+/)?.[0]
  if (!invite) throw new Error('No link for the first account')
  await walk({
    machine: name, hq: `http://${machines.address(name)}:${PORT}`, link: invite, console: 'http://127.0.0.1:7801',
    model: sh("getent ahostsv4 host.lima.internal | awk 'NR==1{print $1}'"),
  })
}

/** What a person does with a Site in its cluster. */
async function inCluster() {
  // The site runs in the cluster, and Docker has none of it.
  if (sh("docker ps -a --format '{{.Names}}' | grep -- -site- || true")) throw new Error('The site runs in Docker, not in the cluster')
  console.log(sh('k3s kubectl get pods -A -o wide; free -m; df -h / | tail -1'))
  checkRights()
  say('a conversation, answered by an agent in the cluster')
  await firstAccount()
  const runs = sh("k3s kubectl get pods -A -l agenthix.io/container --field-selector=status.phase=Running -o jsonpath='{range .items[*]}{.metadata.namespace} {.metadata.name}{\"\\n\"}{end}'").split('\n').filter(l => l.startsWith('agenthix-runs-'))
  if (!runs.length) throw new Error(`No agent ran in the cluster:\n${sh('k3s kubectl get pods -A; k3s kubectl logs -n agenthix-site deployment/site --tail=60')}`)
  if (sh("docker ps -a --format '{{.Names}}' | grep -- agenthix-agent || true")) throw new Error('An agent ran in Docker')
  for (const [ns, pod] of runs.map(l => l.split(' '))) {
    // The peak counts files the kernel kept in memory and would give up; `anon` is what the programs themselves hold.
    const [peak, , held] = sh(`k3s kubectl -n ${ns} exec ${pod} -- sh -c 'cat /sys/fs/cgroup/memory.peak; grep "^anon " /sys/fs/cgroup/memory.stat'`).split(/\s+/).map(n => Math.round(Number(n) / 1024 ** 2))
    console.log(`${ns}: ${held} MB held by its programs once the task ended, ${peak} MB at most with files kept in memory`)
  }
  if (leaves) {
    await computerLeaves({
      hq: `http://${machines.address(name)}:${PORT}`, first: name, second: SECOND, console: 'http://127.0.0.1:7801', prepare: n => prepare(n, SECOND_PARTS), until,
      model: sh("getent ahostsv4 host.lima.internal | awk 'NR==1{print $1}'"), left: n => machines.sh(n, CLUSTER_LEFT),
    })
  } else if (computers) {
    say('a project\'s secrets, from the switch in the Vault to a command on a Computer')
    await browse({
      machine: name, spec: 'computer-secrets', model: sh("getent ahostsv4 host.lima.internal | awk 'NR==1{print $1}'"),
      env: { INSTALL_TEST_HQ: `http://${machines.address(name)}:${PORT}`, INSTALL_TEST_CONSOLE: 'http://127.0.0.1:7801', INSTALL_TEST_COMPUTERS: '1' },
    })
  } else if (older) await upgradeFromOlder({ hq: `http://${machines.address(name)}:${PORT}`, first: name, second: SECOND, console: 'http://127.0.0.1:7801', image: `agenthix-host:${TAG}`, prepare: n => prepare(n, SECOND_PARTS), newer: n => copyOf && useKept(n, STATE), until, upgrade })
  else if (firstLost) {
    await firstMachineLost({
      hq: `http://${machines.address(name)}:${PORT}`, first: name, second: SECOND, console: 'http://127.0.0.1:7801', prepare: n => prepare(n, SECOND_PARTS), until,
      renew: async (copied) => {
        machines.start(MACHINE)
        const { from, key } = await copied()
        await prepare(name, PARTS)
        console.log(sh(`docker exec -i agenthix-host agenthix restore --from ${from}`, { input: `\n${key}\ny\n` }))
        await connected()
      },
    })
  } else await everythingElse()
}

async function install() {
  await prepare(name, PARTS, fromMac)
  say('install')
  const from = Date.now()
  console.log(agenthix(`install --address http://${machines.address(name)}:${PORT} --image-tag ${TAG} --yes`))
  say(`installed in ${Math.round((Date.now() - from) / 1000)} seconds`)
  await connected()
  console.log(agenthix('status'))
}

refuseOldImages()
if (copyOf) refuseWithoutBase()
const deleted = keep || process.env.INSTALL_TEST_KEEP ? async () => {} : await deleteWhenThisEnds([name, ...(two ? [SECOND.name] : [])])
machines.start(MACHINE)
let passed = false
try {
  if (fromMac) {
    await macToLinux({
      hq: `http://${machines.address(name)}:${PORT}`, name, console: 'http://127.0.0.1:7801', connected, exportTo: option('--export-to'), restoreFrom: option('--restore-from'),
      start: async () => { machines.start(MACHINE); await prepare(name, PARTS) },
      // The account is made here, for the steps that sign in as its first admin.
      install: async () => { await install(); await firstAccount() },
    })
  } else {
    await install()
    await inCluster()
  }
  passed = true
} finally {
  if (!passed) {
    if (two && machines.list()[SECOND.name] === 'Running') console.log(machines.sh(SECOND.name, 'docker logs --tail 40 agenthix-host 2>&1; journalctl -u k3s --no-pager | tail -40; nft list tables', { allowFail: true }))
    console.log(sh(`docker ps -a --format '{{.Names}} {{.Status}}'; docker logs --tail 40 agenthix-host 2>&1; k3s kubectl get pods -A -o wide 2>&1; for n in agenthix-site agenthix-site-db; do k3s kubectl -n $n describe pods 2>&1 | tail -25; k3s kubectl -n $n logs --all-containers --tail=40 -l agenthix.io/part 2>&1; done; for c in hq-web hq-server; do docker logs --tail 20 agenthix-$c 2>&1; done; journalctl -b -u k3s --no-pager | grep -i 'network policy'; iptables -S FORWARD`, { allowFail: true }))
  }
  if (!keep && (passed || !process.env.INSTALL_TEST_KEEP)) {
    machines.remove(name)
    if (two && machines.list()[SECOND.name]) machines.remove(SECOND.name)
    await deleted()
  }
}
