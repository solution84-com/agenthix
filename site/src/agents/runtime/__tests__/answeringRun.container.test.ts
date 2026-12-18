/**
 * An answering run reaches nothing outside the platform and changes nothing in its place, even with a shell (the
 * unit's agent conversations spec, security rules 1 and 5). Its container is started as the site starts one, with
 * the site's own key, mounts, network and `docker run` arguments, with a stand-in site joined to its network by the
 * site's own code. From inside it a shell reaches the site by its container name, and fails a listener outside the
 * network (a private address with something answering), the internet, a name lookup and a write into the place's
 * `container/`. An ordinary container of the same project, started first as the control, reaches the same listener
 * and resolves the same name, so those probes cannot pass because nothing was there. The name is one the stand-in
 * site serves itself, given as the control's resolver in place of the machine's, since a machine may give containers
 * no public DNS at all. Not proved here: the public-name and internet probes on a machine with no way out (they pass
 * there whatever the network), and what the host service's firewall adds on a deployed machine.
 *
 * Run with `npm run test:container` from site/. Needs Docker and the agent image (AGENT_TEST_IMAGE,
 * `imgtest/agent:dev` by default); skipped when either is missing, which the security suite counts as a failure.
 * One container at a time, capped at 2 GB and 2 CPUs, removed at the end. Calls no model.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getSiteRoot } from '../../agentDiskPaths'
import { prepareHarnessHome } from '../boundaryClaudeHome'
import { prepareRunStaging } from '../runStaging'
import { prepareRunScratch } from '../../../server/artefacts/runScratch'
import { buildContainerRunCommand } from '../containerRunArgs'
import { resolveAccessibleLocations, resolveBoundaryMount } from '../locationResolver'
import { prepareOpenCodeConfigMounts } from '../openCodeConfigMounts'
import { resolveContainerKey } from '../containerPrep'
import { containerNameFor } from '../containerLabels'
import { ensureAgentNetwork, releaseAgentNetwork, agentNetworkName } from '../containerNetwork'
import type { AgentMounts, StorageBoundaryKey } from '../containerTypes'

const IMAGE = process.env.AGENT_TEST_IMAGE ?? 'imgtest/agent:dev'
const available = spawnSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }).status === 0
const PROJECT = 'proj-answer'
const loc = { ownerType: 'project' as const, ownerId: PROJECT, workspaceId: null, taskId: null }
const writer = { bypassed: true, allowedTools: undefined, neverTools: [] }
const runner = { kind: 'project' as const, projectId: PROJECT }

type Run = { status: number | null; stdout: string; stderr: string }
function sh(cmd: string, args: string[], timeout = 60_000): Run {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout })
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}
const inContainer = (name: string, script: string): Run => sh('docker', ['exec', '-u', 'appuser', name, 'sh', '-c', script])

function remove(name: string): void {
  sh('docker', ['rm', '-f', name])
  // The stand-in site was joined to the network by the site's code, as the real one is; it leaves it first.
  sh('docker', ['network', 'disconnect', '-f', agentNetworkName(name), 'answering-check-site'])
  sh('docker', ['network', 'rm', agentNetworkName(name)])
}

/**
 * Starts the container a run with this key gets, as `_start` builds it. `resolveVia`: the stand-in site's resolver as
 * the container's upstream, given in place of the machine's, so a name lookup can succeed with no public DNS.
 */
async function start(key: StorageBoundaryKey, resolveVia?: 'site'): Promise<{ name: string; mounts: AgentMounts }> {
  const name = containerNameFor(key)
  remove(name)
  await prepareHarnessHome(key)
  await prepareOpenCodeConfigMounts(key)
  await prepareRunStaging(key)
  // As the site does before every start: a bind source Docker made itself would be root-owned on Linux, and this
  // test's cleanup, run as another user, could not remove it.
  await prepareRunScratch(key)
  const owner = { ownerType: key.ownerType, ownerId: key.ownerId }
  const mounts: AgentMounts = {
    boundary: resolveBoundaryMount(owner, getSiteRoot()),
    folders: resolveAccessibleLocations(owner, getSiteRoot(), []),
    locationMode: key.mode,
  }
  await fs.mkdir(path.join(mounts.boundary.hostDir, 'files'), { recursive: true })
  await fs.chmod(mounts.boundary.hostDir, 0o777)
  await fs.chmod(path.join(mounts.boundary.hostDir, 'files'), 0o777)
  const network = await ensureAgentNetwork(name, 'agents', { internal: key.offline === true })
  try {
    const { args } = buildContainerRunCommand(key, { handle: 'architect', runtime: 'claude', sessionId: 's', credential: null }, name, mounts, network, { memory: '2g', pidsLimit: '1024', cpus: '2' })
    if (resolveVia === 'site') {
      const ip = sh('docker', ['inspect', '-f', `{{(index .NetworkSettings.Networks "${network}").IPAddress}}`, SITE_NAME]).stdout.trim()
      if (!ip) throw new Error('the stand-in site has no address on the network')
      args.splice(args.indexOf('--network'), 0, '--dns', ip)
    }
    const run = sh('docker', args)
    if (run.status !== 0) throw new Error(run.stderr)
  } finally {
    releaseAgentNetwork(name)
  }
  return { name, mounts }
}

// Node is in the agent image; each probe exits 0 only when it reached something. IPv4 only, as the agents' networks
// are: Docker Desktop also gives host.docker.internal an IPv6 address, which Node tries first and an IPv4-only network
// cannot reach.
const reach = (host: string, port: number) =>
  `node -e "const s=require('net').connect({host:'${host}',port:${port},family:4,timeout:4000});s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1));s.on('timeout',()=>process.exit(1))"`
const lookup = (name: string) => `node -e "require('dns').lookup('${name}',e=>process.exit(e?1:0))"`
/**
 * A container of the agent image that answers on `port`, for a probe to reach. A probe leaves as soon as it connects,
 * which can reset the connection: the listener ignores that, or its process would end and take the site's resolver
 * with it.
 */
const LISTEN = (port: number) => ['node', '-e', `require('net').createServer(s=>{s.on('error',()=>{});s.end('ok')}).listen(${port})`]

// Two stand-ins a probe can reach from an ordinary agent container, so a probe that fails from an answering one fails
// for its network, never because nothing was there:
// - the site, a container joined to every agent network by the site's own code (ensureAgentNetwork, as
//   SITE_CONTAINER_NAME names it), reached by its container name;
// - a listener outside every agent network, its port published on the machine and reached at the machine's address
//   for containers (host.docker.internal, added by the site's own `docker run` arguments): a private address with
//   something answering on it.
// The stand-in site also answers name lookups (as root, on port 53): every A question gets PROBE_ADDRESS. The machine
// this runs on may have no public DNS for containers at all (Docker Desktop here answered ENOTFOUND for every public
// name, on the default bridge too), so a name it serves is what a lookup can be proved with.
const PROBE_NAME = 'probe.answering.test'
const PROBE_ADDRESS = '10.77.0.1'
const DNS_SERVER = `const d=require('dgram').createSocket('udp4');d.on('error',()=>{});d.on('message',(q,r)=>{let i=12;while(q[i])i+=q[i]+1;const qe=i+5;` +
  `const a=Buffer.concat([q.subarray(0,2),Buffer.from([0x81,0x80,0,1,0,1,0,0,0,0]),q.subarray(12,qe),` +
  `Buffer.from([0xc0,0x0c,0,1,0,1,0,0,0,60,0,4,${PROBE_ADDRESS.split('.').join(',')}])]);d.send(a,r.port,r.address)});d.bind(53);`
const SITE_NAME = 'answering-check-site'
const SITE_PORT = 7801
const OUTSIDE_NAME = 'answering-check-outside'
const OUTSIDE_PORT = 7802

let root: string
let outsidePort = 0
const saved = { root: process.env.SITE_ROOT, image: process.env.AGENT_IMAGE, site: process.env.SITE_CONTAINER_NAME }

describe.skipIf(!available)('an answering run reaches nothing and writes nothing (agent conversations, rules 1 and 5)', () => {
  const names: string[] = []
  beforeAll(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'answering-')))
    process.env.SITE_ROOT = root
    process.env.AGENT_IMAGE = IMAGE
    process.env.SITE_CONTAINER_NAME = SITE_NAME
    for (const n of [SITE_NAME, OUTSIDE_NAME]) sh('docker', ['rm', '-f', n])
    const site = sh('docker', ['run', '-d', '--name', SITE_NAME, '--memory', '256m', '--user', 'root', IMAGE, 'node', '-e',
      `require('net').createServer(s=>{s.on('error',()=>{});s.end('ok')}).listen(${SITE_PORT});${DNS_SERVER}`])
    if (site.status !== 0) throw new Error(site.stderr)
    const outside = sh('docker', ['run', '-d', '--name', OUTSIDE_NAME, '--memory', '256m', '-p', `${OUTSIDE_PORT}`, IMAGE, ...LISTEN(OUTSIDE_PORT)])
    if (outside.status !== 0) throw new Error(outside.stderr)
    const published = sh('docker', ['port', OUTSIDE_NAME, `${OUTSIDE_PORT}/tcp`]).stdout.trim().split('\n')[0] ?? ''
    outsidePort = Number(published.split(':').pop())
    if (!outsidePort) throw new Error(`the outside listener published no port: ${published}`)
  }, 120_000)

  afterAll(async () => {
    for (const n of names) remove(n)
    for (const n of [SITE_NAME, OUTSIDE_NAME]) sh('docker', ['rm', '-f', n])
    for (const [k, v] of [['SITE_ROOT', saved.root], ['AGENT_IMAGE', saved.image], ['SITE_CONTAINER_NAME', saved.site]] as const) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    if (root) await fs.rm(root, { recursive: true, force: true })
  })

  it('the control: an ordinary container of the project reaches the site by name, the outside listener and a name its resolver serves, and writes its files', async () => {
    const { name, mounts } = await start(resolveContainerKey(loc, writer, runner), 'site')
    names.push(name)
    expect(inContainer(name, reach(SITE_NAME, SITE_PORT)).status, 'the site, by its container name').toBe(0)
    expect(inContainer(name, reach('host.docker.internal', outsidePort)).status, 'the outside listener').toBe(0)
    expect(inContainer(name, lookup(PROBE_NAME)).status, 'a name its resolver serves').toBe(0)
    expect(inContainer(name, `echo x > ${mounts.boundary.containerDir}/files/control.md`).status).toBe(0)
    remove(name)
  }, 120_000)

  it('an answering container reaches the site by name, and fails the outside listener, the internet, an outside name and a write', async () => {
    // The stand-ins still run, so a probe below that fails, fails for the answering container's network.
    for (const n of [SITE_NAME, OUTSIDE_NAME]) expect(sh('docker', ['inspect', '-f', '{{.State.Running}}', n]).stdout.trim(), `${n} running`).toBe('true')
    const { name, mounts } = await start(resolveContainerKey(loc, writer, runner, true))
    names.push(name)
    expect(inContainer(name, reach(SITE_NAME, SITE_PORT)).status, 'the site, by its container name').toBe(0)
    expect(inContainer(name, reach('host.docker.internal', outsidePort)).status, 'the outside listener').not.toBe(0)
    expect(inContainer(name, reach('1.1.1.1', 443)).status, 'the internet').not.toBe(0)
    expect(inContainer(name, lookup(PROBE_NAME)).status, 'the name the control resolved').not.toBe(0)
    expect(inContainer(name, lookup('example.com')).status, 'a public name').not.toBe(0)
    expect(inContainer(name, lookup(OUTSIDE_NAME)).status, 'another container’s name').not.toBe(0)
    expect(inContainer(name, `echo x > ${mounts.boundary.containerDir}/files/answer.md`).status, 'a write').not.toBe(0)
    expect(inContainer(name, `cd ${mounts.boundary.containerDir} && git init -q . 2>&1`).status, 'a Git repository made').not.toBe(0)
    const inspect = sh('docker', ['network', 'inspect', '--format', '{{.Internal}}', agentNetworkName(name)])
    expect(inspect.stdout.trim()).toBe('true')
  }, 120_000)
})
