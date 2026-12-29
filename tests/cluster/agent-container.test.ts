/**
 * An agent's container as the Site itself starts it on a cluster (ADR-0241), with its own account's few rights and
 * the cluster's rules in force: its folders, its limits, commands in it, and its end.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { siteAccountName } from '../../host/src/cluster/siteAccount'
import { siteRules } from '../../host/src/cluster/siteRules'
import type { ClusterApi } from '../../site/src/agents/cluster/api'
import { clusterContainers, namespaceFor } from '../../site/src/agents/cluster/containers'
import { startOnCluster } from '../../site/src/agents/cluster/startAgent'
import { containerNameFor, installLabels, labelKey } from '../../site/src/agents/runtime/containerLabels'
import type { AgentAsk } from '../../site/src/agents/runtime/containers/startAgent'
import { harnessHomeFor, runStagingFor } from '../../site/src/agents/runtime/harnessHomes'
import { runScratchFor } from '../../site/src/server/artefacts/runScratch'
import { apply, fillProcessor, first, kubectl, machines, must, removeNamespaces, run, until } from './harness'
import { removeSiteRules } from './harness/guards'
import { siteEndpoints } from './harness/site'
import { siteApi, starterImage } from './harness/siteApi'

const SITE = 'agent-container-site'
const FULL = 'agent-container-full'
const ROOT = '/var/lib/agenthix-agent-test'
const key = { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } } as const
const NAME = containerNameFor(key)
const site = {
  machine: first.name, root: ROOT, endpoints: siteEndpoints(SITE), machines: machines.map(m => m.address),
  called: { name: 'site', address: '10.0.0.9' },
}
const PROJECT = `${ROOT}/projects/p1`
const ask = (code: string[] = []): AgentAsk => ({
  name: NAME, key,
  ctx: { handle: 'coder', runtime: 'claude-code', sessionId: 's1', invokerUserId: 'u1', credential: null },
  mounts: {
    boundary: { hostDir: `${PROJECT}/container`, containerDir: '/projects/p1' }, folders: [], locationMode: 'rw',
    readOnly: code.map(id => ({ hostDir: `${PROJECT}/code/${id}`, containerDir: `/projects/p1/workspaces/${id}` })),
  },
  limits: { memory: '256m', pidsLimit: '4096', cpus: '1' },
})
const before = { root: process.env.SITE_ROOT, image: process.env.AGENT_IMAGE }

let api: ClusterApi
let close = () => {}
let on: ReturnType<typeof clusterContainers>
const sh = (script: string) => on.run(NAME, ['sh', '-c', script], { timeoutMs: 30_000 }).then(o => o.stdout.trim())

beforeAll(async () => {
  process.env.SITE_ROOT = ROOT
  process.env.AGENT_IMAGE = starterImage()
  const folders = [`${PROJECT}/container/workspaces/w1`, `${PROJECT}/code/w1`, harnessHomeFor(key), runStagingFor(key), runScratchFor(key)]
  must(run(first, `rm -rf ${ROOT}; mkdir -p ${folders.join(' ')} ${harnessHomeFor(key)}/.config/opencode ${harnessHomeFor(key)}/.opencode; echo main > ${PROJECT}/code/w1/file; chown -R 1001:1001 ${ROOT}`), 'No folders')
  ;({ api, close } = await siteApi(SITE))
  apply(siteRules({ root: ROOT, account: siteAccountName(SITE) }))
  on = clusterContainers(api, site)
  await startOnCluster(api, site, ask())
}, 300_000)

afterAll(() => {
  close()
  removeSiteRules()
  removeNamespaces(namespaceFor(NAME), SITE, FULL)
  kubectl(['delete', 'clusterrolebinding,clusterrole', 'agenthix-site', '--ignore-not-found'])
  kubectl(['delete', 'pv', ...['container', 'code', 'homes', 'run-staging', 'run-scratch'].map(f => `${namespaceFor(NAME)}-${f}`), '--ignore-not-found', '--timeout=60s'])
  run(first, `rm -rf ${ROOT}`)
  for (const [name, value] of [['SITE_ROOT', before.root], ['AGENT_IMAGE', before.image]] as const) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

describe('started by the Site', () => {
  test('is found by its labels, runs, and has the limits it was given', async () => {
    expect(await on.list({ labels: { ...installLabels(), [labelKey('owner')]: 'project:p1' }, show: [labelKey('runner')], timeoutMs: 5000 }))
      .toEqual([{ name: NAME, labels: { [labelKey('runner')]: 'user:u1' } }])
    expect(await on.isRunning(NAME, 5000)).toBe(true)
    expect(await on.facts(NAME, 5000)).toEqual({ oomKilled: false, memory: 256 * 1024 ** 2, pids: 0 })
    expect(await sh('cat /sys/fs/cgroup/memory.max; cat /sys/fs/cgroup/cpu.max')).toBe(`${256 * 1024 ** 2}\n100000 100000`)
  })

  test('writes where a run may, and nowhere else', async () => {
    const writes = async (dir: string) => (await sh(`touch ${dir}/t 2>/dev/null && echo yes || echo no`)) === 'yes'
    for (const dir of ['/projects/p1', '/home/appuser', '/run/scratch', '/tmp', '/home/agent']) expect(await writes(dir), dir).toBe(true)
    for (const dir of ['/', '/run/staging', '/home/appuser/.config/opencode', '/home/appuser/.opencode', '/etc']) expect(await writes(dir), dir).toBe(false)
    expect(must(run(first, `stat -c '%u' ${PROJECT}/container/t`), 'Not on the machine')).toBe('1001')
    expect(await sh('cat /home/appuser/.opencode/.gitignore')).toContain('node_modules')
  })

  test('finds the Site by its name', async () => { expect(await sh('getent hosts site')).toMatch(/^10\.0\.0\.9\s/) })
})

describe("the Site's account", () => {
  const may = (verb: string, what: string, ...rest: string[]) => kubectl(['--as', siteAccountName(SITE), 'auth', 'can-i', verb, what, ...rest]).out.trim().endsWith('yes')
  test.each([
    ['get', 'secrets', '-A'], ['create', 'secrets', '-n', 'kube-system'], ['create', 'serviceaccounts/token', '-A'], ['create', 'clusterrolebindings'], ['patch', 'clusterroles'],
    ['escalate', 'clusterroles'], ['impersonate', 'users'], ['delete', 'validatingadmissionpolicies'], ['patch', 'validatingadmissionpolicybindings'],
    ['delete', 'validatingwebhookconfigurations'], ['patch', 'nodes'], ['delete', 'nodes'], ['create', 'nodes'], ['get', 'nodes/proxy'], ['delete', 'networkpolicies', '-A'], ['create', 'deployments', '-A'],
  ])('may not %s %s', (verb, what, ...rest) => { expect(may(verb, what, ...rest)).toBe(false) })
  test('may do what a run needs', () => { expect(may('create', 'pods', '-A')).toBe(true) })
})

describe('a command in it', () => {
  test('has its values and its folder, and passes a large input and output whole', async () => {
    const child = on.open(NAME, ['sh', '-c', 'printf "%s %s " "$KEY" "$PWD"; wc -c; head -c 3000000 /dev/zero'], { folder: '/projects/p1', env: { KEY: 'a value' } })
    const parts: Buffer[] = []
    child.stdout!.on('data', (d: Buffer) => parts.push(d))
    child.stdin!.write(Buffer.alloc(2_000_000, 'x'))
    child.stdin!.end()
    expect(await new Promise(r => child.once('close', r))).toBe(0)
    const out = Buffer.concat(parts)
    expect(out.subarray(0, 60).toString()).toMatch(/^a value \/projects\/p1 2000000\n/)
    expect(out.length).toBe('a value /projects/p1 2000000\n'.length + 3_000_000)
  })

  test('says how it failed', async () => {
    await expect(on.run(NAME, ['sh', '-c', 'echo why >&2; exit 7'], { timeoutMs: 30_000 })).rejects.toMatchObject({ code: 7, stderr: 'why\n' })
  })

  test('answers fast enough for a turn, which runs several', async () => {
    const started = Date.now()
    for (let i = 0; i < 10; i++) await sh('true')
    const each = (Date.now() - started) / 10
    console.log(`An exec takes ${Math.round(each)} ms, the tunnel included`)
    expect(each).toBeLessThan(1000)
  })
})

describe('its end', () => {
  test('it is removed, and started again with one more folder, its files kept', async () => {
    await sh('echo kept > /projects/p1/note')
    expect(await on.remove(NAME, 30_000)).toBe('removed')
    expect(await on.remove(NAME, 30_000)).toBe('absent')
    const started = Date.now()
    await startOnCluster(api, site, ask(['w1']))
    console.log(`A start takes ${Date.now() - started} ms, with the image there`)
    expect(await sh('cat /projects/p1/note /projects/p1/workspaces/w1/file; touch /projects/p1/workspaces/w1/t 2>/dev/null || echo refused')).toBe('kept\nmain\nrefused')
  })

  test('waits while the machine has no room for it, and starts once it has', async () => {
    await on.remove(NAME, 30_000)
    fillProcessor(FULL)
    const said: boolean[] = []
    const asked = ask()
    let done = false
    const started = startOnCluster(api, site, { ...asked, ctx: { ...asked.ctx, onWaitForRoom: w => said.push(w), stillWanted: () => Promise.resolve(true) } }, 60_000)
      .finally(() => { done = true })
    await until('It waiting', 30, () => said.length > 0)
    expect({ said, done }).toEqual({ said: [true], done: false })
    must(kubectl(['-n', FULL, 'delete', 'pod', 'full', '--wait=true']), 'Not removed')
    await started
    expect(said).toEqual([true, false])
    expect(await sh('echo runs')).toBe('runs')
  }, 120_000)

  test('one that can never start says why', async () => {
    const image = process.env.AGENT_IMAGE
    await on.remove(NAME, 30_000)
    process.env.AGENT_IMAGE = '127.0.0.1:1/none:1'
    try {
      await expect(startOnCluster(api, site, ask())).rejects.toThrow(/could not start: .*none/)
    } finally {
      process.env.AGENT_IMAGE = image
    }
  })
})
