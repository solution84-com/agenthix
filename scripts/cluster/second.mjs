// The install test's second machine (`install.mjs --two`): a new Linux machine with Docker and the host service alone,
// added to the installed Site from the Fleet Console, used, restarted, taken out, and added again. The Site is renamed,
// and the second time the machine leaves, a project is kept on it and moves first. Before that it is lost, and the
// project it kept is restored from its hourly backup (backups.mjs).
import { firstOnes, keptCopy, lostMachine } from './backups.mjs'
import * as machines from './machines.mjs'
import { browse } from './walk.mjs'

const NEW_NAME = 'Workshop'
const LOST = { name: 'Kept over there', file: 'kept-over-there.txt' }
const MOVED = { name: 'Moves with it', file: 'moves-with-it.txt' }
/** Prints the file of a project, wherever on the machine it is kept. */
export const find = file => `find /root/.agenthix -xdev -name ${file} -not -path '*/arriving/*' -exec cat {} + 2>/dev/null || true`
const say = line => console.log(`[second machine] ${line}`)

/** A small web server on the second machine, answering in the cluster, as a run on it will be reached. */
const probe = (node, image) => JSON.stringify({
  apiVersion: 'v1', kind: 'Pod', metadata: { name: 'probe', namespace: 'default' },
  spec: { nodeSelector: { 'kubernetes.io/hostname': node }, terminationGracePeriodSeconds: 0, containers: [{
    name: 'probe', image, imagePullPolicy: 'Never', command: ['node', '-e', "require('http').createServer((q, r) => r.end('from ' + process.env.NODE)).listen(8080, '0.0.0.0')"],
    env: [{ name: 'NODE', valueFrom: { fieldRef: { fieldPath: 'spec.nodeName' } } }],
  }] },
})

/** The first machine's disk with 18 of 100 free: too little for a new project, and enough for Kubernetes to keep its images. */
const FILL = `read free total < <(df -Pk /var/lib/rancher | awk 'NR == 2 { print $4, $3 + $4 }'); fallocate -l $((free - total * 18 / 100))K /var/lib/filler`

/** `problem` says what is still wrong, or nothing. */
async function within(seconds, problem) {
  for (const end = Date.now() + seconds * 1000; ;) {
    const now = problem()
    if (!now) return
    if (Date.now() > end) throw new Error(now)
    await new Promise(r => setTimeout(r, 3000))
  }
}

/** One step of the browser's part, as a fleet admin. `its`: the second machine's own name; `site`: the Site's now. */
export const inBrowser = ({ hq, first, second, console: fleetConsole, site, its }) => (name, env = {}) => browse({
  machine: first, spec: 'second-machine', second,
  env: { INSTALL_TEST_CONSOLE: fleetConsole, INSTALL_TEST_STEP: name, INSTALL_TEST_SITE: site(), INSTALL_TEST_SECOND_NAME: its, INSTALL_TEST_HQ: hq, ...env },
})

/** A project whose files are on the second machine: made while the first one has too little disk for a new one. */
export async function projectKept({ first, second, node, step }, { name, file }) {
  const on = script => machines.sh(first, script)
  say(`a project kept there: ${name}`)
  on(FILL)
  // Said again by each machine's host service within a minute or so.
  const roomy = () => on(`k3s kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name} {.metadata.annotations.agenthix\\.io/disk}{"\\n"}{end}'`).split('\n').map(l => l.trim()).filter(l => { const d = JSON.parse(l.slice(l.indexOf('{'))); return d.freeBytes >= d.totalBytes * 0.2 }).map(l => l.split(' ')[0])
  const until = async (what, test) => {
    for (const end = Date.now() + 300_000; !test();) {
      if (Date.now() > end) throw new Error(`${what} did not happen: ${roomy().join(', ')} have room`)
      await new Promise(r => setTimeout(r, 5000))
    }
  }
  await until('The first machine saying it is full', () => roomy().join() === node)
  await step('project', { INSTALL_TEST_PROJECT: name, INSTALL_TEST_FILE: file })
  if (machines.sh(second, find(file)) !== 'of-this-project' || on(find(file))) throw new Error('The project is not kept on the second machine alone')
  on('rm /var/lib/filler')
  await until('The first machine saying it has room', () => roomy().length === 2)
}

/** @param {{ hq: string, first: string, second: { name: string }, site: string, console: string, prepare(name: string): Promise<void>, left(name: string): string, copy: string }} ask `copy`: where on the first machine the backup the second keeps goes. Gives its key. */
export async function secondMachine({ hq, first, second, site: made, prepare, left, copy, console: fleetConsole }) {
  const on = (script, options) => machines.sh(first, script, options)
  const there = (script, options) => machines.sh(second.name, script, options)
  machines.start(second)
  await prepare(second.name)
  const hostName = there('hostname')
  let site = made
  const step = inBrowser({ hq, first, second: second.name, console: fleetConsole, site: () => site, its: hostName })
  const nodes = () => on("k3s kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name} {.status.conditions[?(@.type==\"Ready\")].status} {.spec.taints[*].key}{\"\\n\"}{end}'").split('\n').map(l => l.trim())
  const ready = async () => {
    for (const end = Date.now() + 180_000; ;) {
      const now = nodes()
      if (now.length === 2 && now.every(n => /^\S+ True$/.test(n))) return now
      if (Date.now() > end) throw new Error(`The cluster has not two ready machines: ${now.join('; ')}`)
      await new Promise(r => setTimeout(r, 3000))
    }
  }

  say('added in the Fleet Console')
  const from = Date.now()
  await step('add')
  say(`added in ${Math.round((Date.now() - from) / 1000)} seconds, the browser's steps included: ${(await ready()).join('; ')}`)
  const node = nodes().map(n => n.split(' ')[0]).find(n => n.endsWith('-2'))
  // On a Mac's test machines the first can run no virtual machine, so all of it comes for the second and goes with it.
  const firstCan = on('test -c /dev/kvm && echo yes || true') === 'yes'
  // It is itself a virtual machine, so it has them off until a fleet admin switches them on.
  await step('computers')
  const switched = Date.now()
  await within(400, () => {
    const said = on(`k3s kubectl -n kubevirt get kubevirt kubevirt -o jsonpath='{.status.phase}' 2>&1; echo; k3s kubectl -n kubevirt get pods -l kubevirt.io=virt-handler --field-selector=status.phase=Running -o jsonpath='{.items[*].spec.nodeName}'`, { allowFail: true }).split('\n')
    return (said[0] !== 'Deployed' || !said[1]?.split(' ').includes(node)) && `It can't run Computers yet: ${said.join('; ')}\n${on('k3s kubectl -n kubevirt get pods 2>&1', { allowFail: true })}`
  })
  say(`it can run Computers, ${Math.round((Date.now() - switched) / 1000)} seconds after they were switched on there`)
  const answers = () => {
    on('k3s kubectl apply -f - && k3s kubectl wait --for=condition=Ready pod/probe --timeout=90s', { input: probe(node, 'agenthix-agent:latest') })
    // From a pod on the first machine, over the encrypted link.
    const ip = on("k3s kubectl get pod probe -o jsonpath='{.status.podIP}'")
    const site = on('k3s kubectl get pods -n agenthix-site -o name | head -1')
    const said = on(`k3s kubectl exec -n agenthix-site ${site} -- node -e "fetch('http://${ip}:8080').then(r => r.text()).then(console.log)"`)
    if (said !== `from ${node}`) throw new Error(`The pod on ${node} answered ${said}`)
    on('k3s kubectl delete pod probe --wait=true')
    return said
  }
  say(`a pod there answers the Site's: ${answers()}`)
  const link = on('ip -d -o link show flannel-wg; cat /sys/class/net/flannel-wg/statistics/tx_bytes')
  if (!/wireguard/.test(link)) throw new Error(`The machines are not linked over WireGuard: ${link}`)
  const stored = there('cat /etc/rancher/k3s/agenthix-join-token; stat -c %a /etc/rancher/k3s/agenthix-join-token')
  if (/::server:/.test(stored) || !/600$/.test(stored)) throw new Error("The second machine holds the cluster's lasting token, or others can read what it joined with")

  const keepProject = project => projectKept({ first, second: second.name, node, step }, project)

  say('its restart')
  machines.stop(second.name)
  machines.start(second)
  await ready()
  say(`ready again, and ${answers()}`)
  const untold = on("docker logs agenthix-console 2>&1 | grep -i 'not told' || true")
  if (untold) throw new Error(`The machine that came back was not told of the others: ${untold}`)

  say('the Site renamed')
  await step('rename', { INSTALL_TEST_NEW_NAME: NEW_NAME })
  site = NEW_NAME
  if (!on('docker exec agenthix-host agenthix status').includes(`Site ${site}`)) throw new Error("The machine doesn't say the Site's new name")

  let key
  for (const again of [true, false]) {
    if (!again) {
      await firstOnes(first, node)
      await keepProject(LOST)
      const its = { INSTALL_TEST_PROJECT: LOST.name, INSTALL_TEST_FILE: LOST.file }
      await lostMachine({ first, second, node, file: LOST.file, find: find(LOST.file), step: name => step(name, its), ready })
      await keepProject(MOVED)
      const kept = await keptCopy(first, second.name)
      machines.copyBetween(second.name, kept.folder, first, copy)
      say(`the first machine's backup, ${on(`du -sh ${copy} | cut -f1`)}, copied off the machine that keeps it`)
      key = kept.key
    }
    say('taken out')
    await step(again ? 'remove' : 'removeKept', { INSTALL_TEST_PROJECT: MOVED.name })
    // The last to leave keeps a copy, the only one on another machine until it has left.
    const onBoth = () => {
      const [here, still] = [on(find(MOVED.file)), there(find(MOVED.file))]
      if (here !== 'of-this-project' || still !== here) throw new Error(`The project's file is not on both: "${here}" on the first machine, "${still}" on the second`)
    }
    if (!again) { onBoth(); say('its project moved to the first machine') }
    if (nodes().length !== 1) throw new Error(`The cluster still has it: ${nodes().join('; ')}`)
    // Its page says it is out once the cluster is without it, and the machine clears itself right after.
    await within(120, () => { const kept = left(second.name); return kept && `Left on the second machine: ${kept.split('\n').join('; ')}` })
    if (!again) { onBoth(); say('and its copy is still there once the machine has cleared itself') }
    await within(400, () => {
      const there = on('k3s kubectl get namespace kubevirt --ignore-not-found -o name')
      if (firstCan) return !there && 'What runs virtual machines went, with a machine left that can run them'
      return there && 'What runs virtual machines stayed, with no machine left to run one'
    })
    const reach = there(`timeout 5 bash -c 'echo > /dev/tcp/${machines.address(first)}/6443' && echo open || echo closed`, { allowFail: true })
    if (!reach.endsWith('closed')) throw new Error("The first machine still answers the cluster's port to it")
    await step('disconnect')
    if (again) { say('added again'); await step('add'); await ready() }
  }
  return key
}
