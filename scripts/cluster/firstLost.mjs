// The install test's lost first machine (`install.mjs --first-lost`): a project is kept on the second machine, then the
// first one is gone with its disk. The Site is restored on a new machine from the copy the second one kept, and the
// second one is taken out and added again, as a fleet admin would. It must bring its project with it.
import { firstOnes, keptCopy } from './backups.mjs'
import * as machines from './machines.mjs'
import { find, inBrowser, projectKept } from './second.mjs'

const KEPT = { name: 'Outlives the first', file: 'outlives-the-first.txt' }
const COPY = '/root/kept-copy'
const say = line => console.log(`[first machine lost] ${line}`)

/** @param {{ hq: string, first: string, second: { name: string }, console: string, prepare(name: string): Promise<void>, until(what: string, seconds: number, test: () => unknown): Promise<void>, renew(copied: () => Promise<{ from: string, key: string }>): Promise<void> }} ask `renew`: starts a new first machine, and restores it once `copied` gives the folder there and its key. */
export async function firstMachineLost({ hq, first, second, console: fleetConsole, prepare, until, renew }) {
  const on = (script, options) => machines.sh(first, script, options)
  machines.start(second)
  await prepare(second.name)
  const step = inBrowser({ hq, first, second: second.name, console: fleetConsole, site: () => on('hostname'), its: machines.sh(second.name, 'hostname') })
  const nodes = () => on("k3s kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name} {.status.conditions[?(@.type==\"Ready\")].status}{\"\\n\"}{end}'").split('\n').map(l => l.trim())
  const both = () => until('Both machines being ready', 180, () => nodes().filter(n => n.endsWith(' True')).length === 2)
  await step('add')
  await both()
  const node = nodes().map(n => n.split(' ')[0]).find(n => n.endsWith('-2'))
  await firstOnes(first, node)
  await projectKept({ first, second: second.name, node, step }, KEPT)
  const { key, folder } = await keptCopy(first, second.name)
  const address = machines.address(first)

  say('gone, with its disk')
  machines.remove(first)
  await renew(async () => {
    if (machines.address(first) !== address) throw new Error(`The new machine has the address ${machines.address(first)}, not ${address}: HQ would have to be told`)
    machines.copyBetween(second.name, folder, first, COPY)
    return { from: COPY, key }
  })
  say(`the Site is back on a new machine: ${nodes().join('; ')}`)
  if (on(find(KEPT.file))) throw new Error("The other machine's project came back with the first one's backup, so this proves nothing")

  // Both reach HQ again by themselves, which the Fleet Console needs to ask either for anything.
  for (const m of [first, second.name]) await until(`${m} reaching HQ again`, 180, () => /through HQ at \S+\s+Connected\.|This machine is connected to it/.test(machines.sh(m, 'docker exec agenthix-host agenthix status', { allowFail: true })))
  for (const now of ['remove', 'disconnect', 'add']) {
    say(`the second machine: ${now}`)
    await step(now)
    if (machines.sh(second.name, find(KEPT.file)) !== 'of-this-project') throw new Error(`The second machine's project is gone after: ${now}`)
  }
  await both()
  if (!nodes().some(n => n.startsWith(`${node} `))) throw new Error(`The second machine is not known by its name again, ${node}: ${nodes().join('; ')}`)
  await step('workAgain', { INSTALL_TEST_PROJECT: KEPT.name, INSTALL_TEST_FILE: KEPT.file })
  if (machines.sh(second.name, find(`again-${KEPT.file}`)) !== 'back again' || on(find(`again-${KEPT.file}`))) throw new Error('The agent did not work on the project where it is kept')
  say('an agent works on its project again, on the second machine')
}
