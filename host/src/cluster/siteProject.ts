/**
 * The site's project run in its cluster, with what `docker compose` does for one in Docker (docker/docker.ts, which
 * asks here first): start, stop, remove, its state, its logs and a command in it. The project's file is the same, and
 * says which it is.
 */
import fs from 'node:fs'
import path from 'node:path'
import { CLUSTER_SITE_ADDRESS, HOME_LABEL, HOME_PART, homeFolder, machineNumber } from '@agenthix/core'
import type { ServiceState } from '../docker/docker'
import { parseReference } from '../images/published'
import { Kubectl } from './kubectl'
import type { HeldImage } from './machine'
import { homeName, IMAGE_ID, PACKAGES, POSTGRES_USER, SITE_LABEL, VERSION, serviceNamespace, siteObjects, type SiteFile, type SiteFolders } from './sitePods'
import { siteAccountName } from './siteAccount'
import { KIND_LABEL, siteRules } from './siteRules'

const SERVICES = ['site-db', 'site'] as const
const START_MS = 5 * 60_000

type Pod = {
  metadata: { labels?: Record<string, string>; annotations?: Record<string, string>; deletionTimestamp?: string }
  status?: { phase?: string; containerStatuses?: { ready?: boolean; restartCount?: number; state?: Record<string, unknown> }[] }
}

export class SiteProject {
  constructor(
    private readonly kubectl: Kubectl,
    /** The site's project file, wherever it is asked by a container's name. */
    private readonly file: string,
    private readonly figuresFolder: () => Promise<string>,
    /** The Site's machines after the first, by their names in the cluster. */
    private readonly homes: () => string[] = () => [],
  ) {}

  private read(file: string): SiteFile | null {
    try {
      const project = JSON.parse(fs.readFileSync(file, 'utf8'), (_, v: unknown) => (typeof v === 'string' ? v.replaceAll('$$', '$') : v)) as Partial<SiteFile>
      return project['x-cluster'] ? project as SiteFile : null
    } catch {
      return null
    }
  }

  private project(file: string): SiteFile {
    const project = this.read(file)
    if (!project) throw new Error(`${file} is not a site's that runs in a cluster`)
    return project
  }

  is(file: string): boolean {
    return this.read(file) !== null
  }

  /** Beside the site's data folder, never in it: the site may read and write what is there. */
  private async folders(p: SiteFile): Promise<SiteFolders> {
    return { database: path.posix.join(path.posix.dirname(p['x-cluster'].root), 'database'), figures: await this.figuresFolder() }
  }

  private async apply(file: string, running: readonly string[]): Promise<SiteFile> {
    const p = this.project(file)
    const folders = await this.folders(p)
    const homes = this.homes()
    // A folder that is there keeps its owner: what is in it may not be the site's.
    await this.kubectl.machine.script(
      // A folder with another machine's mounted on it is never looked into: that machine may be off.
      'own() { [ -d "$2" ] || install -d -m 0700 -o "$1" -g "$1" "$2"; }; own 1001 "$1"; own 1001 "$1/$4"; own "$3" "$2"; shift 4; for at in "$@"; do grep -qF " $at " /proc/self/mountinfo || mkdir -p "$at"; done',
      [p['x-cluster'].root, folders.database, String(POSTGRES_USER), PACKAGES, ...homes.map(m => homeFolder(p['x-cluster'].root, p['x-cluster'].machine, m))],
    )
    const { site, 'site-db': db } = p.services
    const held: Record<string, HeldImage | null> = {}
    for (const ref of [db.image, site.image, site.environment.AGENT_IMAGE, site.environment.EXECUTOR_IMAGE]) {
      if (!ref) continue
      held[ref] = await this.kubectl.machine.imageHere(ref)
      await this.kubectl.machine.giveImage(ref, held[ref])
    }
    // A published one is fetched by the machine that starts the first Computer; one built here is nowhere else.
    const computer = site.environment.COMPUTER_IMAGE
    const built = computer && parseReference(computer).digest === null ? await this.kubectl.machine.imageHere(computer) : null
    if (built) await this.kubectl.machine.giveImage(computer!, built)
    await this.removeVolumes([])
    await this.kubectl.apply([...siteRules({ root: p['x-cluster'].root, account: siteAccountName(p.name) }), ...siteObjects(p, folders, CLUSTER_SITE_ADDRESS, running, held, homes)])
    await this.kubectl.call(['-n', p.name, 'delete', 'deployment,service,secret,persistentvolumeclaim,persistentvolume', '-l', `agenthix.io/part=${HOME_PART}${homes.length ? `,${HOME_LABEL} notin (${homes.join(',')})` : ''}`, '--timeout=60s'], { timeoutMs: 90_000 })
    return p
  }

  /** Whenever the Site's machines changed: a process for each after the first, and none for one that left. */
  async keepHomes(): Promise<void> {
    const p = this.read(this.file)
    if (!p) return
    const wanted = async (service: string) => Number(await this.kubectl.call(['-n', serviceNamespace(p, service), 'get', 'deployment', service, '--ignore-not-found', '-o', 'jsonpath={.spec.replicas}']))
    const running = []
    for (const s of SERVICES) if (await wanted(s)) running.push(s)
    await this.apply(this.file, running)
  }

  private async ready(p: SiteFile, service: string): Promise<void> {
    await this.kubectl.call(['-n', serviceNamespace(p, service), 'rollout', 'status', `deployment/${service}`, `--timeout=${START_MS / 1000}s`], { timeoutMs: START_MS + 30_000 })
  }

  async up(file: string): Promise<void> {
    await this.ready(await this.apply(file, SERVICES), 'site-db')
  }

  async create(file: string): Promise<void> {
    await this.apply(file, [])
  }

  async startOnly(file: string, services: readonly string[]): Promise<void> {
    const p = await this.apply(file, services)
    for (const s of services) await this.ready(p, s)
  }

  /** The database last, since the site's processes write to it until they have ended. */
  async stop(file: string): Promise<void> {
    const p = this.project(file)
    const homes = ['-n', p.name, '-l', `agenthix.io/part=${HOME_PART}`]
    if ((await this.kubectl.call([...homes, 'get', 'deployment', '-o', 'name'])).trim()) {
      await this.kubectl.call([...homes, 'scale', 'deployment', '--replicas=0'])
      await this.letGoWhereSilent(['-n', p.name, '-l', `agenthix.io/part=${HOME_PART}`])
      await this.kubectl.call([...homes, 'wait', '--for=delete', 'pod', '--timeout=120s'], { timeoutMs: 150_000 })
    }
    for (const s of ['site', 'site-db']) {
      const ns = serviceNamespace(p, s)
      if (!(await this.kubectl.call(['-n', ns, 'get', 'deployment', s, '--ignore-not-found', '-o', 'name'])).trim()) continue
      await this.kubectl.call(['-n', ns, 'scale', `deployment/${s}`, '--replicas=0'])
      await this.kubectl.call(['-n', ns, 'wait', '--for=delete', 'pod', '-l', `agenthix.io/part=${s}`, '--timeout=120s'], { timeoutMs: 150_000 })
    }
  }

  /**
   * A machine that is off never says that its pods have ended, and everything would wait for it. They end there when it
   * is back, before anything new starts. What it keeps is in no backup of this machine, and nothing is put back there.
   */
  private async letGoWhereSilent(which: readonly string[], namespaces?: readonly string[]): Promise<void> {
    const nodes = await this.kubectl.list<{ metadata: { name: string }; status?: { conditions?: { type: string; status: string }[] } }>(['nodes'])
    const silent = nodes.filter(n => !n.status?.conditions?.some(c => c.type === 'Ready' && c.status === 'True')).map(n => n.metadata.name)
    if (!silent.length) return
    const pods = await this.kubectl.list<{ metadata: { name: string; namespace: string }; spec?: { nodeName?: string } }>(['pods', ...which])
    for (const { metadata: { name, namespace }, spec } of pods) {
      if (!spec?.nodeName || !silent.includes(spec.nodeName) || (namespaces && !namespaces.includes(namespace))) continue
      await this.kubectl.call(['-n', namespace, 'delete', 'pod', name, '--ignore-not-found', '--force', '--grace-period=0', '--wait=false'])
    }
  }

  /** Everything the site made in the cluster for its agents: whole namespaces, and the volumes kept for them. */
  async removeAgents(): Promise<void> {
    await this.removeNamespaces(['-l', `${KIND_LABEL}=runs`])
  }

  private async removeNamespaces(which: readonly string[]): Promise<void> {
    const names = (await this.kubectl.list<{ metadata: { name: string } }>(['namespaces', ...which]).catch(() => [])).map(n => n.metadata.name)
    if (names.length) {
      await this.kubectl.call(['delete', 'namespace', ...names, '--wait=false'])
      await this.letGoWhereSilent(['-A'], names)
      await this.kubectl.call(['delete', 'namespace', ...names, '--ignore-not-found', '--timeout=180s'], { timeoutMs: 200_000 })
    }
    await this.removeVolumes(names)
  }

  /**
   * The volumes of these namespaces, and any whose claim is gone: a removal that was cut off leaves them, and the same
   * volume made again would never be given to its new claim. The folder a volume names is never touched.
   */
  private async removeVolumes(names: readonly string[]): Promise<void> {
    const volumes = await this.kubectl.list<{ metadata: { name: string }; spec: { claimRef?: { namespace?: string } }; status?: { phase?: string } }>(['persistentvolumes'])
    const theirs = volumes.filter(v => {
      const namespace = v.spec.claimRef?.namespace ?? ''
      return names.includes(namespace) || (v.status?.phase === 'Released' && v.metadata.name.startsWith(`${namespace}-`))
    }).map(v => v.metadata.name)
    if (theirs.length) await this.kubectl.call(['delete', 'persistentvolume', ...theirs, '--ignore-not-found', '--timeout=60s'], { timeoutMs: 90_000 })
  }

  /** The site, its agents and its database's data. The data folder is left, as compose leaves a folder it was given. */
  async remove(file: string): Promise<void> {
    const p = this.project(file)
    await this.stop(file)
    await this.removeAgents()
    await this.removeNamespaces(['-l', `${SITE_LABEL}=true`])
    await this.kubectl.machine.script('rm -rf -- "$1"', [(await this.folders(p)).database])
  }

  async states(file: string): Promise<ServiceState[]> {
    this.project(file)
    const pods = await this.kubectl.list<Pod>(['pods', '-A', '-l', `agenthix.io/part in (${SERVICES.join(',')})`])
    return SERVICES.flatMap(service => {
      const pod = pods.find(x => x.metadata.labels?.['agenthix.io/part'] === service && !x.metadata.deletionTimestamp)
      const c = pod?.status?.containerStatuses?.[0]
      if (!pod) return [{ service, state: 'exited', health: '' }]
      const state = c?.state?.running ? 'running' : (c?.restartCount ?? 0) > 0 ? 'restarting' : 'created'
      return [{ service, state, health: c?.ready ? 'healthy' : state === 'running' ? 'starting' : '' }]
    })
  }

  /** As compose prints them: `<container> | <time> <line>`. */
  async logs(file: string, tail: number, service?: string, since?: string): Promise<string> {
    const p = this.project(file)
    const all = [...SERVICES.map(s => ({ s, name: s as string, container: p.services[s].container_name })), ...this.homes().map(m => ({ s: 'site' as const, name: homeName(m), container: `${p.services.site.container_name}-${machineNumber(m)}` }))]
    const parts = await Promise.all(all.filter(({ s }) => !service || s === service).map(async ({ s, name, container }) => {
      const args = ['-n', serviceNamespace(p, s), 'logs', `deployment/${name}`, '--timestamps', `--tail=${tail}`, ...(since ? [`--since-time=${since}`] : [])]
      const out = await this.kubectl.call(args).catch(() => '')
      return out.split('\n').filter(Boolean).map(line => `${container} | ${line}`)
    }))
    return parts.flat().join('\n')
  }

  private serviceOf(container: string) {
    const p = this.read(this.file)
    const service = p && SERVICES.find(s => p.services[s].container_name === container)
    return p && service ? { p, service } : null
  }

  /** What the pod running now under a container's name was started from; undefined for a container that is Docker's. */
  async runs(container: string): Promise<{ imageId: string; version: string } | null | undefined> {
    const at = this.serviceOf(container)
    if (!at) return undefined
    const pods = await this.kubectl.list<Pod>(['pods', '-n', serviceNamespace(at.p, at.service), '-l', `agenthix.io/part=${at.service}`])
    const pod = pods.find(x => !x.metadata.deletionTimestamp && x.status?.containerStatuses?.[0]?.state?.running)
    return pod ? { imageId: pod.metadata.annotations?.[IMAGE_ID] ?? '', version: pod.metadata.annotations?.[VERSION] ?? '' } : null
  }

  /** Docker's arguments for a command in one of the two, by its container's name; null for a container that is Docker's. */
  async execArgs(container: string, command: readonly string[]): Promise<string[] | null> {
    const at = this.serviceOf(container)
    if (!at) return null
    return this.kubectl.args(['-n', serviceNamespace(at.p, at.service), 'exec', '-i', `deployment/${at.service}`, '--', ...command])
  }
}
