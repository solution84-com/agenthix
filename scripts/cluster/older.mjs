// The install test's upgrade (`install.mjs --from-older-k3s`): the Site is installed, on two machines, by a host service
// that sets up an older K3s, then upgraded as a person would. Every machine's K3s must have moved, with what was there.
import { K3S } from '../../host/src/cluster/pins.ts'
import * as machines from './machines.mjs'
import { OLDER } from './olderPins.mjs'
import { browse } from './walk.mjs'

const READY = `k3s kubectl get nodes -o jsonpath='{.items[*].status.conditions[?(@.type=="Ready")].status}'`
const say = line => console.log(`[older K3s] ${line}`)

/** This checkout's host service, but for the K3s it sets up. */
export function olderHostImage(name, from, to) {
  const swaps = [[K3S.version, OLDER.version], [K3S.installScript, OLDER.installScript], ...['arm64', 'amd64'].flatMap(a => [[K3S[a].binary, OLDER[a].binary], [K3S[a].images, OLDER[a].images]])]
  machines.sh(name, `printf 'FROM ${from}\\nUSER root\\nRUN sed -i ${swaps.map(([a, b]) => `-e s/${a}/${b}/`).join(' ')} /app/dist/*.js\\n' | docker build -q -t ${to} -`)
}

const k3s = name => /v\d\S+/.exec(machines.sh(name, 'k3s --version'))[0]

/** @param {{ hq: string, first: string, second: { name: string }, console: string, image: string, prepare(name: string): Promise<void>, newer(name: string): void, until(what: string, seconds: number, test: () => unknown): Promise<void>, upgrade(): Promise<void> }} ask `image`: this checkout's host service. `newer`: has a machine keep the newer K3s's files where they would be downloaded to. */
export async function upgradeFromOlder({ hq, first, second, console: fleetConsole, image, prepare, newer, until, upgrade }) {
  const on = (script, options) => machines.sh(first, script, options)
  machines.start(second)
  await prepare(second.name)
  await browse({
    machine: first, spec: 'second-machine', second: second.name,
    env: { INSTALL_TEST_CONSOLE: fleetConsole, INSTALL_TEST_STEP: 'add', INSTALL_TEST_SITE: on('hostname'), INSTALL_TEST_SECOND_NAME: machines.sh(second.name, 'hostname'), INSTALL_TEST_HQ: hq },
  })
  const both = [first, second.name]
  for (const m of both) if (k3s(m) !== OLDER.version) throw new Error(`${m} runs K3s ${k3s(m)}, not the older one`)
  on('k3s kubectl create configmap written-before -n default --from-literal=by=the-older-one')
  const pods = () => on("k3s kubectl get pods -A -l 'agenthix.io/container' -o jsonpath='{range .items[*]}{.metadata.uid} {end}'")
  const agents = pods()

  // A development build's machines are each switched by hand; a published one moves by itself.
  for (const m of [...both].reverse()) {
    say(`${m}: its host service switched`)
    // A machine that has just joined takes its first hourly backup, which a switch waits for.
    await until(`${m}'s backup ending`, 300, () => {
      const said = machines.sh(m, `docker exec agenthix-host agenthix upgrades host --image ${image} --yes 2>&1 || echo refused`, { allowFail: true })
      if (!said.endsWith('refused')) return true
      if (!/A backup is\s+running/.test(said)) throw new Error(said)
    })
    await until(`${m}'s new host service answering`, 240, () => machines.sh(m, `[ "$(docker inspect -f '{{.Image}}' agenthix-host)" = "$(docker image inspect -f '{{.Id}}' ${image})" ] && docker exec agenthix-host agenthix status >/dev/null 2>&1 && echo yes`, { allowFail: true }) === 'yes')
  }
  for (const m of both) if (k3s(m) !== OLDER.version) throw new Error(`${m}'s K3s moved outside an upgrade`)
  for (const m of both) newer(m)
  say('the upgrade')
  const from = Date.now()
  await upgrade()
  say(`done in ${Math.round((Date.now() - from) / 1000)} seconds`)
  const versions = () => on("k3s kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name} {.status.nodeInfo.kubeletVersion} {.status.conditions[?(@.type==\"Ready\")].status}{\"\\n\"}{end}'").split('\n').map(l => l.trim())
  // The second machine's own K3s follows once the first's has moved.
  await until('Every machine moving', 240, () => versions().length === 2 && versions().every(v => !v.includes(OLDER.version) && v.endsWith(' True')))
  if (on("k3s kubectl get configmap written-before -n default -o jsonpath='{.data.by}'") !== 'the-older-one') throw new Error('What the older K3s held is gone')
  say(pods() === agents ? 'the agents there went on' : 'the agents there were made again')
  // A machine lets go of the one it could have gone back to once its new K3s has started.
  for (const m of both) await until(`${m} letting go of the older K3s`, 60, () => !machines.sh(m, 'ls -d /var/lib/rancher/k3s/agenthix-before 2>/dev/null || true'))
  say(`every machine moved: ${versions().join('; ')}`)
  // A machine that restarts long after it joined, when the token it joined with lets nothing in.
  on("k3s token list | awk 'NR > 1 { print $1 }' | xargs -r -n 1 k3s token delete")
  if (on("k3s token list | awk 'NR > 1'")) throw new Error('The token it joined with still lets it in')
  machines.stop(second.name)
  machines.start(second)
  await until('The second machine being ready with no token that lets it in', 180, () => on(READY) === 'True True')
  say('the second machine came back without a token that lets it in')
}
