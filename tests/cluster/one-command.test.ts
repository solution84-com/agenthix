/**
 * A container that runs one command and is gone (ADR-0241), as the Site starts one on its cluster: a workflow step and
 * its run's proxy, the Git helper and the sign-in. What a step reaches is refused by its network policy alone: the
 * machines' firewall is off.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { siteAccountName } from '../../host/src/cluster/siteAccount'
import { siteRules } from '../../host/src/cluster/siteRules'
import type { ClusterApi } from '../../site/src/agents/cluster/api'
import { clusterContainers, namespaceFor } from '../../site/src/agents/cluster/containers'
import { clusterOnce, clusterProxy } from '../../site/src/agents/cluster/openOnce'
import { sweepCluster } from '../../site/src/agents/cluster/sweep'
import type { OnceAsk, OnceNetwork } from '../../site/src/agents/runtime/containers/openOnce'
import { apply, first, kubectl, machines, must, removeNamespaces, run, until } from './harness'
import { firewall, refuses, removeSiteRules, without } from './harness/guards'
import { siteApi, starterImage } from './harness/siteApi'

const SITE = 'one-command-site'
const ROOT = '/var/lib/agenthix-once-test'
const RUN = `${ROOT}/executor/runs/r1`
const MIB = 1024 ** 2
const place = { machine: first.name, root: ROOT, machines: machines.map(m => m.address) }

let image = ''
let api: ClusterApi
let close = () => {}
let open: ReturnType<typeof clusterOnce>
let count = 0
const problems: unknown[] = []

const ask = (over: Partial<OnceAsk> & { script: string }): OnceAsk => {
  const { script, ...rest } = over
  return { kind: 'commit-helper', name: `once-${++count}`, image, command: ['sh', '-c', script], user: 1001, limits: { memoryBytes: 128 * MIB, cpus: 1 }, network: { kind: 'none' }, ...rest }
}
const ended = (a: OnceAsk, input = '') => new Promise<{ code: number | null; out: string }>((resolve, reject) => {
  const child = open(a)
  let out = ''
  for (const s of [child.stdout!, child.stderr!]) s.on('data', d => { out += d })
  child.on('error', reject)
  child.on('close', code => resolve({ code, out: out.trim() }))
  if (a.input !== false) child.stdin!.end(input)
})
const started = (child: ReturnType<typeof open>) => new Promise<void>((resolve, reject) => { child.once('spawn', () => resolve()); child.on('error', reject) })
/** Its namespace and its volumes are gone. */
const gone = (name: string) => until(`${name} to be gone`, 60, () => {
  const ns = namespaceFor(name)
  return !kubectl(['get', 'namespace', ns, '--ignore-not-found', '-o', 'name']).out.trim() && !kubectl(['get', 'pv', '-o', 'name']).out.includes(ns)
})

beforeAll(async () => {
  firewall(false)
  image = starterImage()
  must(run(first, `rm -rf ${ROOT}; mkdir -p ${RUN}/snapshot ${RUN}/out ${RUN}/workflow ${ROOT}/sign-ins/s1; echo approved > ${RUN}/workflow/file; echo code > ${RUN}/snapshot/file; chown -R 1001:1001 ${ROOT}`), 'No folders')
  const site = await siteApi(SITE)
  close = site.close
  // Leaving the guard out leaves out every rule on the network the Site makes.
  api = !without('network-policy') ? site.api
    : { ...site.api, apply: async (path, object, ms) => { if ((object as { kind: string }).kind !== 'NetworkPolicy') await site.api.apply(path, object, ms) } }
  apply(siteRules({ root: ROOT, account: siteAccountName(SITE) }))
  open = clusterOnce(api, place, err => problems.push(err))
}, 300_000)

afterAll(async () => {
  await sweepCluster(api, new Set(), place.machine).catch(() => {})
  close()
  removeSiteRules()
  removeNamespaces(SITE)
  kubectl(['delete', 'clusterrolebinding,clusterrole', 'agenthix-site', '--ignore-not-found'])
  run(first, `rm -rf ${ROOT}`)
})

describe('one command', () => {
  test('is given its input, its values and its folders, says how it ended, and leaves nothing', async () => {
    const a = ask({
      kind: 'commit-helper', script: 'cat; echo "$PLAIN $HIDDEN"; cat /w/file; echo new > /out/made; touch /w/x 2>/dev/null || echo read-only; pwd; exit 3',
      env: { PLAIN: 'plain' }, hiddenEnv: { HIDDEN: 'hidden' }, folder: '/w',
      folders: [{ source: `${RUN}/snapshot`, target: '/w', readOnly: true }, { source: `${RUN}/out`, target: '/out', readOnly: false }],
      memoryFolders: [{ target: '/tmp', bytes: 16 * MIB, programs: false, owner: 'everyone' }],
    })
    const from = Date.now()
    expect(await ended(a, 'input\n')).toEqual({ code: 3, out: 'input\nplain hidden\ncode\nread-only\n/w' })
    console.log(`One command, start to end, takes ${Date.now() - from} ms`)
    expect(run(first, `cat ${RUN}/out/made; stat -c %u ${RUN}/out/made`).out.trim()).toBe('new\n1001')
    await gone(a.name)
    expect(problems).toEqual([])
  })

  test('its command and its values are nowhere in what Kubernetes keeps of it', async () => {
    const a = ask({ kind: 'executor', script: 'sleep 20 # the-command', hiddenEnv: { HIDDEN: 'the-value' }, env: { PLAIN: 'the-setting' } })
    const child = open(a)
    await started(child)
    const kept = must(kubectl(['-n', namespaceFor(a.name), 'get', 'pods,events,configmaps', '-o', 'json']), 'Not read')
    expect(kept).toContain(a.name)
    for (const word of ['the-command', 'the-value', 'the-setting']) expect(kept).not.toContain(word)
    // Its caller removes a step, and the command ends with it.
    expect(await clusterContainers(api, place).remove(a.name, 30_000)).toBe('removed')
    await gone(a.name)
  })

  test('one with no input, let go of as it runs, ends', async () => {
    const a = ask({ kind: 'claude-login', input: false, script: 'cat; echo ready; sleep 600', folders: [{ source: `${ROOT}/sign-ins/s1`, target: '/c', readOnly: false }] })
    const child = open(a)
    await new Promise<void>((resolve, reject) => { child.stdout!.on('data', () => resolve()); child.on('error', reject) })
    child.kill()
    await gone(a.name)
  })

  test('one let go of before it started leaves nothing', async () => {
    const a = ask({ script: 'echo ran' })
    const child = open(a)
    child.on('error', () => {})
    setTimeout(() => child.kill(), 50)
    await new Promise(r => setTimeout(r, 3000))
    await gone(a.name)
  })

  test('one that can never start says why, and leaves nothing', async () => {
    const a = ask({ script: 'true', image: 'ghcr.io/solution84-com/agenthix-none:none' })
    await expect(ended(a)).rejects.toThrow(/could not start/)
    await gone(a.name)
  })

  test("what a Site that stopped left is found and removed at the next one's start", async () => {
    const a = ask({ kind: 'executor', script: 'sleep 600' })
    const child = open(a)
    await started(child)
    expect(await sweepCluster(api, new Set(), place.machine)).toBeGreaterThanOrEqual(1)
    await gone(a.name)
  })
})

describe('its network', () => {
  const PORT = 443
  const steps = (network: OnceNetwork, script: string) => ended(ask({ kind: 'commit-helper', script, network }))
  const tries = (...at: [string, string, number][]) => at.map(([what, host, port]) => `nc -z -w 3 ${host} ${port} && echo ${what}`).join('; ') + '; true'
  const proxies: { name: string; address: string; network: string }[] = []

  beforeAll(async () => {
    for (const network of ['run-one', 'run-two']) {
      const a = ask({ kind: 'egress-proxy', script: `nc -lk -p 53 & nc -lk -p ${PORT} & nc -z -w 5 ghcr.io 443 && echo ready; wait`, network: { kind: 'proxy', network, address: '', wayOut: '' } })
      const { address, open: start } = await clusterProxy(api, place, a)
      const child = start()
      child.on('error', () => {})
      // It resolves and reaches the internet, and answers on ports below 1024.
      await new Promise<void>((resolve, reject) => { child.stdout!.on('data', () => resolve()); child.on('exit', () => reject(new Error('The proxy ended'))) })
      proxies.push({ name: a.name, address, network })
    }
  }, 120_000)
  afterAll(async () => { for (const p of proxies) await clusterContainers(api, place).remove(p.name, 30_000) })

  test("a step reaches its own run's proxy, which is its name server", async () => {
    const { network, address } = proxies[0]!
    const { out } = await steps({ kind: 'proxied', network, proxy: address }, `cat /etc/resolv.conf; ${tries(['DNS', address, 53], ['HTTPS', address, PORT])}`)
    expect(out).toContain(`nameserver ${address}`)
    expect(out).toContain('DNS\nHTTPS')
  })
  refuses('network-policy', "a step reaches nothing else: not another run's proxy, the cluster's name server, a machine or the internet", async () => {
    const [mine, other] = proxies
    const dns = kubectl(['-n', 'kube-system', 'get', 'svc', 'kube-dns', '-o', 'jsonpath={.spec.clusterIP}']).out.trim()
    expect((await steps({ kind: 'proxied', network: mine!.network, proxy: mine!.address }, tries(['OTHER', other!.address, PORT], ['NAMES', dns, 53], ['MACHINE', first.address, 22], ['INTERNET', '1.1.1.1', 443]))).out).toBe('')
  })
  refuses('network-policy', 'one with no network reaches nothing', async () => {
    expect((await steps({ kind: 'none' }, tries(['PROXY', proxies[0]!.address, PORT], ['INTERNET', '1.1.1.1', 443]))).out).toBe('')
  })
  test('one with a way out reaches the internet by name', async () => {
    expect((await steps({ kind: 'outside' }, tries(['INTERNET', 'ghcr.io', 443]))).out).toBe('INTERNET')
  })
  refuses('network-policy', "one with a way out reaches no proxy and no machine", async () => {
    expect((await steps({ kind: 'outside' }, tries(['PROXY', proxies[0]!.address, PORT], ['MACHINE', first.address, 22]))).out).toBe('')
  })
})
