/**
 * The site and its database as Kubernetes objects (ADR-0240), made from the site's project as `compose/projects.ts`
 * writes it, so one file says what a site is wherever it runs. Each has a namespace of its own, which only the host
 * service writes to, under the restricted Pod Security level. The site's folders stay where they are on the machine.
 */
import { createHash } from 'node:crypto'
import {
  CLUSTER_ENV, CLUSTER_PORTS, clusterSiteAddress, COMPUTER_KIND, CONTAINER_DATABASE_PORT, HOME_PART, homeFolder, homePodLabels, machineNumber,
  restricted, RESTRICTED_NAMESPACE_LABELS, SERVICE_PORTS, SITE_POD_LABELS,
} from '@agenthix/core'
import { LEAVING_TOLERATION, NEEDED_HERE } from './k3s'
import type { HeldImage } from './machine'
import { siteAccount, SITE_ACCOUNT } from './siteAccount'
import { KIND_LABEL } from './siteRules'

/** What the site's project says of its cluster, under `x-cluster`. */
export type ClusterPart = {
  machine: string
  /** The site's data folder, at the same path on the machine as in its container. */
  root: string
  /** Names the site calls that the cluster doesn't know. */
  hosts: { name: string; address: string }[]
}

export type SiteFile = {
  name: string
  services: Record<'site' | 'site-db', { image: string; container_name: string; environment: Record<string, string> }>
  'x-cluster': ClusterPart
}

/** On the site's own namespaces. Never `KIND_LABEL`: what carries that one, the site's account may change (siteRules.ts). */
export const SITE_LABEL = 'agenthix.io/site'

export type SiteFolders = { figures: string; database: string }

export const databaseNamespace = (project: string) => `${project}-db`
export const databaseHost = (project: string) => `site-db.${databaseNamespace(project)}`
export const serviceNamespace = (file: Pick<SiteFile, 'name'>, service: string) => (service === 'site' ? file.name : databaseNamespace(file.name))

/** The user Postgres' image makes for it. */
export const POSTGRES_USER = 70
const FIGURES = '/run/host-figures'
const CONTROL = '/run/agenthix-site'
const PORT = SERVICE_PORTS.site.server
const LINK = CLUSTER_PORTS.siteLink
const COMPUTERS = CLUSTER_PORTS.computers
/** Under the site's data folder: what HQ sent it once for every machine (site/src/packages/packageCache.ts). */
export const PACKAGES = 'packages'
/** Calls to files that wait for a machine that went away each hold a thread; Node has four unless told. */
const FILE_THREADS = '16'
export const homeName = (machine: string) => `${HOME_PART}-${machineNumber(machine)}`

const temporary = (name: string) => ({ name, emptyDir: {} })

function folder(namespace: string, name: string, path: string, machine: string, labels: Record<string, string> = {}): object[] {
  const shared = { storageClassName: '', accessModes: ['ReadWriteOnce'], volumeMode: 'Filesystem' }
  // Kubernetes asks for a size, and doesn't hold a local folder to it.
  const storage = '1Gi'
  const volumeName = `${namespace}-${name}`
  return [
    {
      apiVersion: 'v1', kind: 'PersistentVolume', metadata: { name: volumeName, labels },
      spec: {
        ...shared, capacity: { storage }, persistentVolumeReclaimPolicy: 'Retain', local: { path },
        claimRef: { apiVersion: 'v1', kind: 'PersistentVolumeClaim', namespace, name },
        nodeAffinity: { required: { nodeSelectorTerms: [{ matchExpressions: [{ key: 'kubernetes.io/hostname', operator: 'In', values: [machine] }] }] } },
      },
    },
    { apiVersion: 'v1', kind: 'PersistentVolumeClaim', metadata: { namespace, name, labels }, spec: { ...shared, volumeName, resources: { requests: { storage } } } },
  ]
}
const claimed = (name: string) => ({ name, persistentVolumeClaim: { claimName: name } })

const secret = (namespace: string, name: string, labels: Record<string, string>, values: Record<string, string>) => ({
  apiVersion: 'v1', kind: 'Secret', metadata: { namespace, name, labels }, type: 'Opaque',
  data: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Buffer.from(v).toString('base64')])),
})

/** What a pod was started from: an upgrade's health check counts only a site that runs what it upgraded to. */
export const IMAGE_ID = 'agenthix.io/image-id'
export const VERSION = 'agenthix.io/version'

type Part = { namespace: string; name: string; labels?: Record<string, string>; container: string; image: string; held?: HeldImage | null; values: Record<string, string>; pod: object; inside: object; replicas: number }

/** One pod, replaced whole: two of the site, or of its database, never run at once. */
function deployment({ namespace, name, labels = { 'agenthix.io/part': name }, container, image, held, values, pod, inside, replicas }: Part): object[] {
  // A setting that changed makes a new pod, which a changed Secret alone would not.
  const settings = createHash('sha256').update(JSON.stringify(Object.entries(values).sort())).digest('hex')
  return [
    secret(namespace, name, labels, values),
    {
      apiVersion: 'apps/v1', kind: 'Deployment', metadata: { namespace, name, labels },
      spec: {
        replicas, revisionHistoryLimit: 0, strategy: { type: 'Recreate' }, selector: { matchLabels: labels },
        template: {
          metadata: { labels, annotations: { 'agenthix.io/settings': settings, 'agenthix.io/name': container, [IMAGE_ID]: held?.id ?? '', [VERSION]: values.APP_VERSION ?? '' } },
          spec: {
            ...restricted.pod, ...NEEDED_HERE, ...pod,
            containers: [{ name, image, imagePullPolicy: 'IfNotPresent', envFrom: [{ secretRef: { name } }], securityContext: restricted.container, ...inside }],
          },
        },
      },
    },
  ]
}

const policy = (namespace: string, ingress: object[], egress?: object[]) => ({
  apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { namespace, name: 'boundary' },
  spec: { podSelector: {}, policyTypes: egress ? ['Ingress', 'Egress'] : ['Ingress'], ingress, ...(egress ? { egress } : {}) },
})
const from = (labels: Record<string, string>, port: number) => ({ from: [{ namespaceSelector: { matchLabels: labels } }], ports: [{ protocol: 'TCP', port }] })

/**
 * A process of the Site takes work as soon as it has started, and that work calls it back at its service's address. The
 * address must lead to it by then, not only once Kubernetes has next asked whether it is ready.
 */
const AT_ONCE = { publishNotReadyAddresses: true } as const

type Held = Readonly<Record<string, HeldImage | null>>
type SitePod = { name: string; labels: Record<string, string>; running: readonly string[]; held: Held; home?: { machine: string; address: string; link: string } }

/** The Site's own pod, or, with `home`, the one that works on the files of another of its machines (site/src/server/homes/). */
function sitePod(file: SiteFile, { name, labels, running, held, home }: SitePod): object[] {
  const { site } = file.services
  const { machine: first, root, hosts } = file['x-cluster']
  const { HQ_PAIRING_SECRET: _pairing, ...shared } = site.environment
  const values = !home ? site.environment : {
    ...shared, SITE_ROOT: homeFolder(root, first, home.machine), [CLUSTER_ENV.machine]: home.machine, [CLUSTER_ENV.siteAddress]: home.address,
    [CLUSTER_ENV.siteLink]: home.link, [CLUSTER_ENV.packages]: `${root}/${PACKAGES}`, UV_THREADPOOL_SIZE: FILE_THREADS,
  }
  const start = 'node --enable-source-maps dist/server.js'
  // The image keeps /root to root, and the data folder may be under it on the machine.
  const underRoot = root.startsWith('/root/')
  return deployment({
    namespace: file.name, name, labels, container: home ? `${site.container_name}-${machineNumber(home.machine)}` : site.container_name, image: site.image, held: held[site.image],
    values: { ...values, HOME: '/tmp', [CLUSTER_ENV.executorToolsKey]: held[site.environment.EXECUTOR_IMAGE ?? '']?.toolsKey ?? '' },
    replicas: Number(running.includes('site')),
    pod: {
      serviceAccountName: SITE_ACCOUNT, automountServiceAccountToken: true,
      ...(home ? { tolerations: [LEAVING_TOLERATION] } : {}),
      hostAliases: hosts.map(h => ({ ip: h.address, hostnames: [h.name] })),
      volumes: [...(home ? [name, 'packages'] : ['data']).map(claimed), claimed('figures'), temporary('control'), temporary('tmp'), ...(underRoot ? [temporary('above')] : [])],
    },
    inside: {
      // The image's own command, without its entry point, which starts as root to give the site the Docker socket.
      command: ['sh', '-c', home ? `exec ${start}` : `node node_modules/prisma/build/index.js migrate deploy && exec ${start}`],
      ports: [{ containerPort: PORT }, ...(home ? [] : [{ containerPort: LINK }, { containerPort: COMPUTERS }])],
      readinessProbe: { httpGet: { path: '/health', port: PORT }, periodSeconds: 5 },
      ...(home ? { resources: { requests: { memory: HOME_MEMORY } } } : {}),
      volumeMounts: [
        ...(underRoot ? [{ name: 'above', mountPath: '/root' }] : []),
        ...(home ? [
          // The other machine's folder is mounted here before this pod starts or after. Of a folder above it, a pod gets
          // only what is mounted once it runs.
          { name, mountPath: homeFolder(root, first, home.machine), mountPropagation: 'HostToContainer' }, { name: 'packages', mountPath: `${root}/${PACKAGES}`, readOnly: true },
        ] : [{ name: 'data', mountPath: root }]),
        { name: 'figures', mountPath: FIGURES, readOnly: true }, { name: 'control', mountPath: CONTROL }, { name: 'tmp', mountPath: '/tmp' },
      ],
    },
  })
}

/**
 * Counted by Kubernetes, unlike the Site's own two parts, for which the first machine keeps memory: each further machine
 * adds one of these there. One took 110 MB with its machine's agents at work.
 */
const HOME_MEMORY = '160Mi'

/** For each machine after the first. It runs on the first, so its machine's own agents are the only thing there. */
function homeObjects(file: SiteFile, machine: string, siteAddress: string, running: readonly string[], held: Held): object[] {
  const [name, labels, address] = [homeName(machine), homePodLabels(machine), clusterSiteAddress(machineNumber(machine))]
  const { machine: first, root } = file['x-cluster']
  return [
    ...folder(file.name, name, homeFolder(root, first, machine), first, labels),
    ...sitePod(file, { name, labels, running, held, home: { machine, address, link: `${siteAddress}:${LINK}` } }),
    { apiVersion: 'v1', kind: 'Service', metadata: { namespace: file.name, name, labels }, spec: { ...AT_ONCE, clusterIP: address, selector: labels, ports: [{ port: PORT }] } },
  ]
}

/** `homes`: the Site's machines after the first. `running`: which of the two run; the other is made and kept stopped. `held`: what Docker says of each image. */
export function siteObjects(
  file: SiteFile, folders: SiteFolders, siteAddress: string, running: readonly string[], held: Held = {}, homes: readonly string[] = [],
): object[] {
  const db = file.services['site-db']
  const { machine, root } = file['x-cluster']
  const [ns, dbNs] = [file.name, databaseNamespace(file.name)]
  const namespace = (name: string) => ({ apiVersion: 'v1', kind: 'Namespace', metadata: { name, labels: { ...RESTRICTED_NAMESPACE_LABELS, [SITE_LABEL]: 'true' } } })
  return [
    namespace(ns), namespace(dbNs),
    // The site is asked by agents alone, and by Computers on a port of their own; its database by the site alone. A database calls nobody.
    policy(ns, [from({ [KIND_LABEL]: 'runs' }, PORT), from({ [KIND_LABEL]: COMPUTER_KIND }, COMPUTERS)]),
    policy(dbNs, [from({ 'kubernetes.io/metadata.name': ns }, CONTAINER_DATABASE_PORT)], []),
    ...siteAccount(ns),
    ...folder(dbNs, 'data', folders.database, machine),
    ...folder(ns, 'data', root, machine),
    ...folder(ns, 'figures', folders.figures, machine),
    ...deployment({
      namespace: dbNs, name: 'site-db', container: db.container_name, image: db.image, held: held[db.image], values: db.environment, replicas: Number(running.includes('site-db')),
      pod: {
        securityContext: { ...restricted.pod.securityContext, runAsUser: POSTGRES_USER, runAsGroup: POSTGRES_USER },
        volumes: [claimed('data'), temporary('run'), temporary('tmp')],
      },
      inside: {
        ports: [{ containerPort: CONTAINER_DATABASE_PORT }],
        readinessProbe: { exec: { command: ['pg_isready', '-U', 'postgres'] }, periodSeconds: 5, timeoutSeconds: 5 },
        volumeMounts: [
          { name: 'data', mountPath: '/var/lib/postgresql/data' }, { name: 'run', mountPath: '/var/run/postgresql' }, { name: 'tmp', mountPath: '/tmp' },
        ],
      },
    }),
    { apiVersion: 'v1', kind: 'Service', metadata: { namespace: dbNs, name: 'site-db' }, spec: { selector: { 'agenthix.io/part': 'site-db' }, ports: [{ port: CONTAINER_DATABASE_PORT }] } },
    ...folder(ns, 'packages', `${root}/${PACKAGES}`, machine),
    ...sitePod(file, { name: SITE_POD_LABELS['agenthix.io/part'], labels: SITE_POD_LABELS, running, held }),
    { ...policy(ns, [{ from: [{ podSelector: { matchLabels: { 'agenthix.io/part': HOME_PART } } }], ports: [{ protocol: 'TCP', port: LINK }] }]), metadata: { namespace: ns, name: 'homes' } },
    { apiVersion: 'v1', kind: 'Service', metadata: { namespace: ns, name: 'site' }, spec: { ...AT_ONCE, clusterIP: siteAddress, selector: SITE_POD_LABELS, ports: [{ name: 'agents', port: PORT }, { name: 'homes', port: LINK }, { name: 'computers', port: COMPUTERS }] } },
    ...homes.flatMap(home => homeObjects(file, home, siteAddress, running, held)),
  ]
}
