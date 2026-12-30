import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { composeJson, defaultSiteProject, hqProject } from '../../compose/projects'
import { Docker, type DockerRunner } from '../../docker/docker'
import type { Installation } from '../../state/installation'
import { namesFor } from '../../state/namespace'
import type { InstallSecrets } from '../../state/secrets'
import { Kubectl } from '../kubectl'
import { Machine } from '../machine'
import { SiteProject } from '../siteProject'
import { databaseNamespace, siteObjects, type SiteFile } from '../sitePods'
import { KIND_LABEL } from '../siteRules'

const names = namesFor('agenthix')
const digest = `sha256:${'a'.repeat(64)}`
const secrets = new Proxy({}, { get: (_, k) => `secret-$${String(k)}` }) as InstallSecrets
const subnets = Object.fromEntries([names.hqNetwork, names.siteNetwork, names.edgeNetwork, names.hqLinkNetwork].map((n, i) => [n, `10.214.${i}.0/24`]))
const installation: Installation = {
  namespace: 'agenthix', ports: { hq: 7800, console: null }, agentRange: '10.213.0.0/20', recordedAt: 'then', cluster: { machine: 'agenthix-1', address: '192.0.2.1' },
}
const settings = { name: 'box', version: '0.3.0', images: { 'site-server': `ghcr.io/x/site@${digest}`, agent: `ghcr.io/x/agent@${digest}`, executor: `ghcr.io/x/executor@${digest}` } }
const project = (on: Installation = installation) => defaultSiteProject(names, settings, secrets, { state: '/root/.agenthix' }, subnets, on)

let dir: string
let file: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-cluster-'))
  file = path.join(dir, 'compose.json')
  fs.writeFileSync(file, composeJson(project()))
})
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })

describe("a site's project in a cluster @SC-2619", () => {
  const objects = siteObjects(project() as unknown as SiteFile, { figures: '/figures', database: '/database' }, '10.43.0.20', ['site', 'site-db']) as Record<string, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any -- read as plain JSON
  const find = (kind: string, name: string) => objects.find(o => o.kind === kind && o.metadata.name === name)!

  it('has no way to the Docker of its machine', () => {
    expect(JSON.stringify(objects)).not.toContain('docker.sock')
  })
  it("loses no part of itself to an agent when the machine's memory runs out, one for each further machine included", () => {
    const all = siteObjects(project() as unknown as SiteFile, { figures: '/figures', database: '/database' }, '10.43.0.20', ['site', 'site-db'], {}, ['agenthix-2']) as Record<string, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any
    const pods = all.filter(o => o.kind === 'Deployment')
    expect(pods).toHaveLength(3)
    for (const p of pods) expect(p.spec.template.spec.priorityClassName, p.metadata.name).toBe('system-node-critical')
  })
  it('names each image by its version and its content, as the signing check asks', () => {
    expect(find('Deployment', 'site').spec.template.spec.containers[0].image).toBe(`ghcr.io/x/site:0.3.0@${digest}`)
    expect(project().services.site.environment.AGENT_IMAGE).toBe(`ghcr.io/x/agent:0.3.0@${digest}`)
  })
  it('keeps every setting in a Secret, and none where a pod is described', () => {
    expect(JSON.stringify(objects.filter(o => o.kind !== 'Secret'))).not.toContain('secret-')
  })
  it("gives neither namespace the label of those the site's account may change", () => {
    const own = objects.filter(o => o.kind === 'Namespace')
    expect(own.map(o => o.metadata.name)).toEqual([names.siteProject, databaseNamespace(names.siteProject)])
    for (const o of own) expect(Object.keys(o.metadata.labels)).not.toContain(KIND_LABEL)
  })
  it("is held to the restricted level, and the database is given no way into the cluster's API", () => {
    for (const o of objects.filter(x => x.kind === 'Namespace')) expect(o.metadata.labels['pod-security.kubernetes.io/enforce']).toBe('restricted')
    expect(find('Deployment', 'site-db').spec.template.spec.automountServiceAccountToken).toBe(false)
  })
  it('finds hq-web at the address it is fixed to on the one network the cluster may reach', () => {
    const hq = hqProject(names, { address: 'http://box:7800', bind: '0.0.0.0', trustedProxies: 1, version: '0.3.0' }, secrets, 'box', subnets, installation) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- read as plain JSON
    const [host] = find('Deployment', 'site').spec.template.spec.hostAliases
    expect(host).toEqual({ ip: hq.services['hq-web'].networks.link.ipv4_address, hostnames: [names.container('hq-web')] })
    const open = Object.entries(hq.networks).filter(([, n]) => 'driver_opts' in (n as object)).map(([k]) => k)
    expect(open).toEqual(['link'])
    expect(hq.services['hq-db'].networks).toEqual(['internal'])
  })
})

describe("a process for each of the Site's further machines @SC-2619", () => {
  const objects = siteObjects(project() as unknown as SiteFile, { figures: '/figures', database: '/database' }, '10.43.0.20', ['site', 'site-db'], {}, ['agenthix-3']) as Record<string, any>[] // eslint-disable-line @typescript-eslint/no-explicit-any -- read as plain JSON
  const find = (kind: string, name: string) => objects.find(o => o.kind === kind && o.metadata.name === name)!
  const value = (name: string) => { const v = find('Secret', 'site-home-3').data[name] as string | undefined; return v && Buffer.from(v, 'base64').toString() }

  it("runs the Site's own image on that machine's folder, and is told where the Site is", () => {
    const [own, its] = ['site', 'site-home-3'].map(n => find('Deployment', n).spec.template.spec.containers[0])
    // Each adds to what the first machine holds, so Kubernetes counts it; what the first machine keeps covers the Site's own.
    expect([own.resources, its.resources]).toEqual([undefined, { requests: { memory: '160Mi' } }])
    expect(its.image).toBe(own.image)
    expect([value('CLUSTER_MACHINE'), value('SITE_ROOT'), value('CLUSTER_SITE_ADDRESS'), value('CLUSTER_SITE_LINK'), value('CLUSTER_PACKAGES')])
      .toEqual(['agenthix-3', '/root/.agenthix/site/data-homes/agenthix-3', '10.43.0.130', '10.43.0.20:4202', '/root/.agenthix/site/data/packages'])
    expect(value('DATABASE_URL')).toBeTruthy()
    expect(value('HQ_PAIRING_SECRET')).toBeUndefined()
    expect(find('Service', 'site-home-3').spec).toMatchObject({ clusterIP: '10.43.0.130', selector: { 'agenthix.io/home': 'agenthix-3' } })
    // Its agents call it as soon as it has started, which may be before its next readiness check.
    for (const name of ['site', 'site-home-3']) expect(find('Service', name).spec).toMatchObject({ publishNotReadyAddresses: true })
  })
  it("never changes the Site's database, nor holds the first machine's files", () => {
    const { command, volumeMounts } = find('Deployment', 'site-home-3').spec.template.spec.containers[0]
    expect(command.join(' ')).not.toContain('migrate')
    const mounts = Object.fromEntries((volumeMounts as { mountPath: string }[]).map(m => [m.mountPath, m]))
    expect(mounts['/root/.agenthix/site/data']).toBeUndefined()
    expect(mounts['/root/.agenthix/site/data/packages']).toMatchObject({ readOnly: true })
    expect(mounts['/root/.agenthix/site/data-homes/agenthix-3']).toMatchObject({ mountPropagation: 'HostToContainer' })
  })
  const mayReach = (port: number) => objects.filter(o => o.kind === 'NetworkPolicy').flatMap(o => o.spec.ingress as { from: object[]; ports: { port: number }[] }[]).filter(r => r.ports.some(p => p.port === port)).map(r => r.from)
  it('alone reaches the port where they call the Site', () => {
    expect(mayReach(4202)).toEqual([[{ podSelector: { matchLabels: { 'agenthix.io/part': 'site-home' } } }]])
  })
  it('leaves Computers one port of the Site, which is theirs alone', () => {
    const computers = [{ namespaceSelector: { matchLabels: { 'agenthix.io/kind': 'computer' } } }]
    expect(mayReach(4203)).toEqual([computers])
    for (const port of [4201, 4202, 5432]) expect(JSON.stringify(mayReach(port))).not.toContain('"computer"')
  })
})

describe('which runs it @SC-2619', () => {
  const asked: string[][] = []
  const run: DockerRunner = args => { asked.push(args); return Promise.resolve({ code: 0, stdout: args.includes('json') ? '{"items":[]}' : 'image-id', stderr: '' }) }
  const docker = () => {
    const machine = new Machine(run, () => { throw new Error('not streamed') }, names.hostContainer)
    return new Docker(run, new SiteProject(new Kubectl(machine), file, () => Promise.resolve('/figures')))
  }
  beforeEach(() => { asked.length = 0 })

  it('is the cluster for a project that says so', async () => {
    await docker().composeStop(names.siteProject, file)
    expect(asked.some(a => a.includes('kubectl'))).toBe(true)
    expect(asked.some(a => a[0] === 'compose')).toBe(false)
  })
  it('is Docker for one that does not', async () => {
    fs.writeFileSync(file, composeJson(project({ ...installation, cluster: undefined })))
    await docker().composeStop(names.siteProject, file)
    expect(asked).toEqual([['compose', '-p', names.siteProject, '-f', file, 'stop']])
  })
  it("stops the processes that work on other machines' files before the database they write to", async () => {
    const run2: DockerRunner = args => { asked.push(args); return Promise.resolve({ code: 0, stdout: args.includes('json') ? '{"items":[]}' : 'deployment.apps/x', stderr: '' }) }
    await new Docker(run2, new SiteProject(new Kubectl(new Machine(run2, () => { throw new Error('not streamed') }, 'host')), file, () => Promise.resolve('/figures'))).composeStop(names.siteProject, file)
    const scaled = asked.filter(a => a.includes('scale')).map(a => a.join(' '))
    expect(scaled).toHaveLength(3)
    expect(scaled[0]).toContain('site-home')
    expect(scaled[2]).toContain('deployment/site-db')
  })
  it("has one for each machine the Site has now, stopped while the Site is, and removes that of one that left", async () => {
    let sent = ''
    const seen: DockerRunner = (args, o) => { asked.push(args); sent += o?.input ?? ''; return Promise.resolve({ code: 0, stdout: args.includes('json') ? '{"items":[]}' : args.includes('jsonpath={.spec.replicas}') ? (args.includes('site') ? '0' : '1') : 'id', stderr: '' }) }
    const site = new SiteProject(new Kubectl(new Machine(seen, () => { throw new Error('not streamed') }, 'host')), file, () => Promise.resolve('/figures'), () => ['agenthix-2'])
    await site.keepHomes()
    const made = (JSON.parse(sent) as { items: { kind: string; metadata: { name: string }; spec: { replicas: number } }[] }).items.filter(o => o.kind === 'Deployment')
    expect(made.map(o => [o.metadata.name, o.spec.replicas])).toEqual([['site-db', 1], ['site', 0], ['site-home-2', 0]])
    expect(asked.find(a => a.includes('delete'))!.join(' ')).toContain('agenthix.io/home notin (agenthix-2)')
  })
  it('makes no volume again over one a removal that was cut off left, and leaves what others use', async () => {
    const volume = (name: string, namespace: string, phase: string) => ({ metadata: { name }, spec: { claimRef: { namespace } }, status: { phase } })
    const items = [volume('agenthix-site-db-data', 'agenthix-site-db', 'Released'), volume('agenthix-site-data', 'agenthix-site', 'Bound'), volume('someones', 'other', 'Released')]
    const seen: DockerRunner = args => { asked.push(args); return Promise.resolve({ code: 0, stdout: args.includes('persistentvolumes') ? JSON.stringify({ items }) : 'id', stderr: '' }) }
    await new SiteProject(new Kubectl(new Machine(seen, () => { throw new Error('not streamed') }, 'host')), file, () => Promise.resolve('/figures')).create(file)
    const lines = asked.map(a => a.join(' '))
    const removed = lines.findIndex(l => l.includes('delete persistentvolume '))
    expect(lines[removed]).toContain('delete persistentvolume agenthix-site-db-data --ignore-not-found')
    expect(removed).toBeLessThan(lines.findIndex(l => l.includes('apply')))
  })
  it("reaches the site's container in the cluster, and hq's in Docker", async () => {
    await docker().exec(names.siteContainer, ['true'], '')
    await docker().exec(names.container('hq-server'), ['true'], '')
    expect(asked.at(-2)).toEqual(expect.arrayContaining(['kubectl', 'deployment/site']))
    expect(asked.at(-1)).toEqual(['exec', '-i', names.container('hq-server'), 'true'])
  })
  it("tells an upgrade what the site's pod was started from, never a pod that is going", async () => {
    const pod = (imageId: string, more: object) => ({ metadata: { annotations: { 'agenthix.io/image-id': imageId, 'agenthix.io/version': '0.3.0' }, ...more }, status: { containerStatuses: [{ state: { running: {} } }] } })
    const items = [pod('old', { deletionTimestamp: 'now' }), pod('new', {})]
    const pods: DockerRunner = args => Promise.resolve({ code: 0, stdout: args.includes('json') ? JSON.stringify({ items }) : 'id', stderr: '' })
    const d = new Docker(pods, new SiteProject(new Kubectl(new Machine(pods, () => { throw new Error('not streamed') }, 'host')), file, () => Promise.resolve('/figures')))
    expect(await d.containerImage(names.siteContainer)).toBe('new')
    expect(await d.containerEnv(names.siteContainer)).toEqual({ APP_VERSION: '0.3.0' })
    items.pop()
    expect(await d.containerImage(names.siteContainer)).toBeNull()
  })
  it('gives Kubernetes what a setting says, not what compose needs written', async () => {
    let sent = ''
    const seen: DockerRunner = (args, o) => { sent += o?.input ?? ''; return run(args, o) }
    const site = new SiteProject(new Kubectl(new Machine(seen, () => { throw new Error('not streamed') }, 'host')), file, () => Promise.resolve('/figures'))
    await site.create(file)
    const secret = (JSON.parse(sent) as { items: { kind: string; metadata: { name: string }; data: Record<string, string> }[] }).items.find(o => o.kind === 'Secret' && o.metadata.name === 'site')!
    expect(Buffer.from(secret.data.SECRETS_MASTER_KEY!, 'base64').toString()).toBe('secret-$siteMasterKey')
  })
})
