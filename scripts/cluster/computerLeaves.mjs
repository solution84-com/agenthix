// The install test's Computer on a machine that leaves (`install.mjs --computer-leaves`): the Site's second machine is taken
// out in the Fleet Console while a Computer with work nobody has pushed runs on it. Its work must be in its project before the
// machine is out, also after the machine was cut off from the others for longer than the cluster waits for one. Then twice
// more: the work can't be saved, and the machine has lost its power. Both times the machine stays and its page says so,
// until the fleet admin chooses to lose the work.
import * as machines from './machines.mjs'
import { browse } from './walk.mjs'
import { inBrowser } from './second.mjs'

const say = line => console.log(`[a Computer's machine leaves] ${line}`)

/** @param {{ hq: string, first: string, second: { name: string }, console: string, model: string, prepare(name: string): Promise<void>, until(what: string, seconds: number, test: () => unknown): Promise<void>, left(name: string): string }} ask */
export async function computerLeaves({ hq, first, second, console: fleetConsole, model, prepare, until, left }) {
  const on = (script, options) => machines.sh(first, script, options)
  machines.start(second)
  await prepare(second.name)
  const [site, its] = [on('hostname'), machines.sh(second.name, 'hostname')]
  const step = inBrowser({ hq, first, second: second.name, console: fleetConsole, site: () => site, its })
  const work = (name, env = {}) => browse({
    machine: first, spec: 'computer-leaves', model,
    env: { INSTALL_TEST_CONSOLE: fleetConsole, INSTALL_TEST_STEP: name, INSTALL_TEST_SITE: site, INSTALL_TEST_SECOND_NAME: its, INSTALL_TEST_HQ: hq, ...env },
  })
  const nodes = () => on("k3s kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name}{\"\\n\"}{end}'").split('\n').filter(Boolean)
  const inTheCluster = () => on('k3s kubectl get namespaces -l agenthix.io/kind=computer -o name; k3s kubectl get namespace kubevirt --ignore-not-found -o name')

  /** Longer than the five minutes after which the cluster gives up what runs on a machine that is away. */
  const cutOff = async () => {
    const others = machines.address(first)
    // The cluster has a name of its own for it.
    const node = on(`k3s kubectl get nodes -o wide --no-headers | awk '$6 == "${machines.address(second.name)}" { print $1 }'`)
    if (!node) throw new Error(`The cluster has no machine at the address of ${its}`)
    const ready = () => on(`k3s kubectl get node ${node} -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}'`) === 'True'
    // Something that isn't kept, so that this is seen to have been long enough.
    const image = machines.sh(second.name, 'k3s ctr -n k8s.io images ls -q | grep mirrored-pause | head -1')
    on(`k3s kubectl run not-kept --image=${image} --restart=Never --overrides='{"spec":{"nodeName":"${node}"}}'`)
    await until('What is not kept running', 120, () => on("k3s kubectl get pod not-kept -o jsonpath='{.status.phase}'") === 'Running')
    machines.sh(second.name, `nft -f - <<'N'
table inet cut_off {
  chain in { type filter hook prerouting priority -400; ip saddr ${others} drop; }
  chain out { type filter hook output priority -400; ip daddr ${others} drop; }
}
N`)
    say('the machine is cut off')
    try {
      await until('The cluster missing the machine', 180, () => !ready())
      await until('The cluster giving up what is not kept', 480, () => on("k3s kubectl get pod not-kept -o jsonpath='{.metadata.deletionTimestamp}'") !== '')
    } finally {
      machines.sh(second.name, 'nft delete table inet cut_off')
    }
    await until('The machine being back', 300, ready)
    await until('What was given up ending', 180, () => !on('k3s kubectl get pod not-kept --ignore-not-found -o name'))
    say('the machine is back, and what the cluster gave up on it has ended')
  }

  await work('project')
  for (const [name, more] of [['saves', ''], ['cutOff', ''], ['cannotSave', ' && git remote set-url --push agenthix http://nowhere.invalid/x'], ['silent', '']]) {
    const saved = name === 'saves' || name === 'cutOff'
    say(`${name}: the machine is added, and an agent works on a Computer there`)
    await step('add')
    await step('computers')
    // A released one it downloads by itself; this one was built here, and only the first machine is given it.
    machines.sh(second.name, 'docker save agenthix-computer:install-test | k3s ctr -n k8s.io images import -')
    const file = `only-there-${name}.txt`
    // Worked out there, so that it is the command's answer and not its own text; and only where the repository is.
    await work('work', { INSTALL_TEST_COMMAND: `git fetch agenthix && echo not pushed ${name} $((40 + 2)) | tee ${file}${more}`, INSTALL_TEST_SAID: `not pushed ${name} 42` })
    // The machine sees the Computer by itself, or it would clear itself under one. Asked with nobody to answer, it removes nothing.
    const goes = machines.sh(second.name, 'docker exec agenthix-host agenthix uninstall 2>&1 || true')
    if (!goes.includes('1 Computer running here')) throw new Error(`The machine does not see the Computer that runs on it:\n${goes}`)
    // What Git keeps of any project's repository here; the second machine is home to none.
    const inGit = () => on(`for g in $(find /root/.agenthix -xdev -type d -name objects -not -path '*/worktrees/*' 2>/dev/null); do git -c safe.directory='*' --git-dir="\${g%/objects}" log --all --format=%H -- ${file} 2>/dev/null; done`)
    if (inGit()) throw new Error(`${file} is in its project already, so this proves nothing`)
    if (name === 'cutOff') await cutOff()
    if (name === 'silent') machines.powerCut(second.name)
    say(`${name}: the machine is taken out`)
    const from = Date.now()
    await work(saved ? 'saves' : name)
    say(`${name}: out after ${Math.round((Date.now() - from) / 1000)} seconds, the browser's steps included`)
    if (nodes().length !== 1) throw new Error(`The cluster still has it: ${nodes().join('; ')}`)
    if (!!inGit() !== saved) throw new Error(saved ? `${file} is not in its project: the Computer's work is lost` : `${file} is in its project, so nothing was lost and this proves nothing`)
    // No machine is left that can run one, so what runs them goes too: anything kept of the Computer would hold it up.
    await until('What was left of the Computer going', 600, () => !inTheCluster())
    if (name === 'silent') return
    await until('The machine clearing itself', 120, () => !left(second.name))
    await step('disconnect')
  }
}
