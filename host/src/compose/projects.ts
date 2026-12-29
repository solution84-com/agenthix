/**
 * The compose projects the host service writes into its state folder and runs (host-management spec §6): hq
 * (hq-db, hq-server, the relay from the version that has one with the one-shot that makes its folders, hq-web) and its default site (site-db, site). Every stored name comes from the recorded
 * namespace; every image name from the branding module's `imageName`. Each image is the one install checked and
 * fetched (`images/images.ts`), fixed by its digest, and compose never fetches one itself (`pull_policy: never`).
 *
 * Written as JSON, which is YAML, so no value needs YAML quoting. Compose still interpolates `$` in every string,
 * so each is escaped as `$$` (`composeJson`).
 */
import { CLOUD_URL_SETTING, CLUSTER_ENV, CLUSTER_SITE_ADDRESS, CONTAINER_DATABASE_PORT, DEMO_MODE_ENV, SERVICE_PORTS, previewPatternForDomain, previewPatternForLoopback } from '@agenthix/core'
import type { InstallNames } from '../state/namespace'
import type { ImagePins } from '../images/images'
import { imageRef, isPublishedVersion, parseReference, POSTGRES_IMAGE, versionedRef, type PublishedPart } from '../images/published'
import type { InstallSecrets } from '../state/secrets'
import { cloudSettings, type CloudSettings } from '../config'
import { ipam, type InstallSubnets } from './subnets'
import { installationLabels, type Installation } from '../state/installation'
import { isLocalAddress } from '../install/address'
import { hasPart } from '../images/partsOfVersion'
import { POD_BRIDGE } from '../cluster/k3s'
import { databaseHost, type ClusterPart } from '../cluster/sitePods'
import { relayStorageEnv, relayStorageVolumes, STORAGE_FOLDERS_SERVICE, storageFoldersService } from './relayStorage'

/** Where the host service's state folder is on the machine, which bind mounts must name (the CLI runs inside). */
export type MachinePaths = { state: string }

export type HqSettings = {
  address: string
  /**
   * The address hq-web is published on, on the machine. Its port is the installation's (`installation.json`), recorded
   * there alone.
   */
  bind: string
  /** How many proxies stand in front of hq-web: 1 with nothing in front, 2 behind a front door. */
  trustedProxies: number
  /** Uploaded files' own origin (adr-0114); null where HQ's address can have no subdomain, so uploads are downloads only. */
  filesOrigin?: string | null
  /**
   * Set when a person named the files host (`install --files`, `hq files-address`, `front-door on --files`) rather than
   * taking `files.<HQ's host>`: kept through a new address, a move and a front door turned on without one.
   */
  filesChosen?: true
  /**
   * Live apps' preview domain (live preview spec section 5): every app is answered at `p-<id>.<it>` by hq's relay.
   * Absent or null: live apps are off on an https address.
   */
  previewDomain?: string | null
  version: string
  /** What each image runs as, set when install checked its signature. */
  images?: ImagePins
}

export type SiteSettings = {
  name: string
  version: string
  images?: ImagePins
  /**
   * HQ's address, for a site a Fleet Console added (spec §6, step 5), which presents its own credential there. Absent
   * for HQ's default site, which reaches HQ over the private network on HQ's machine by the pairing secret.
   */
  hqUrl?: string
}

/** How a site reaches HQ and proves itself: the address it dials and the credential it presents. */
export type SiteConnection = { hqUrl: string; credential: string; onHqLinkNetwork: boolean }

const SITE_PORT = SERVICE_PORTS.site.server
export const HQ_WEB_PORT = SERVICE_PORTS.hq.web
/** Inside hq-server, where hq's control socket is (hq reads `HQ_CONTROL_SOCKET`). */
export const HQ_CONTROL_SOCKET = '/tmp/hq-control/control.sock'
/** Inside the site, where the figures volume is mounted: the same place as in the host service's container. */
export const SITE_FIGURES_MOUNT = '/run/host-figures'

export { imageRef }

/** The image a service runs: the one pinned when its signature was checked, else its name for the version. */
const image = (settings: { version: string; images?: ImagePins }, part: PublishedPart) =>
  settings.images?.[part] ?? imageRef(part, settings.version)

/** The same, saying its version beside its digest, as the cluster's signing check asks (ADR-0241). */
const clusterImage = (settings: { version: string; images?: ImagePins }, part: PublishedPart) => {
  const ref = image(settings, part)
  return parseReference(ref).digest ? versionedRef(ref, settings.version) : ref
}

/**
 * The version a service runs as, which its image does not carry: the one it was installed or upgraded to. None for a
 * development build, which then says `dev` as it does when run by hand.
 */
export const versionEnv = (name: string, version: string): Record<string, string> => (isPublishedVersion(version) ? { [name]: version } : {})

/**
 * Every service on HQ's link network drops the right to send raw packets, which Docker otherwise grants. The Fleet
 * Console takes that network's gateway, on its own address there, as Docker's forwarding of its published port
 * (console/src/http/guards.ts); without raw packets no container there can forge the gateway's address or answer ARP
 * for it, so none can complete a connection that passes for it. None of them needs raw packets.
 */
export const LINK_NETWORK_CAPS = { cap_drop: ['NET_RAW'] }

/** A demo's setting (adr-0186), in hq-server's, the relay's and the site's environment; nothing on any other installation. */
const demoEnv = (installation: Installation): Record<string, string> => (installation.demo ? { [DEMO_MODE_ENV]: 'true' } : {})

/**
 * Logs capped at three files of 10 MB a container: a demo's containers, and every front door (which can log a
 * visitor's address), so the demo's privacy notice can say how long its logs last.
 */
export const CAPPED_LOGS = { driver: 'json-file', options: { 'max-size': '10m', 'max-file': '3' } } as const

function withDemoLogs<T extends { services: Record<string, object> }>(installation: Installation, project: T): T {
  if (!installation.demo) return project
  const services = Object.fromEntries(Object.entries(project.services).map(([k, v]) => [k, { ...v, logging: CAPPED_LOGS }]))
  return { ...project, services } as T
}

export const siteDataPath = (paths: MachinePaths) => `${paths.state.replace(/\/+$/, '')}/site/data`

/** The address hq's default site dials: hq-web by its container name, over the private network they share. */
export const defaultSiteHqUrl = (names: InstallNames) => `http://${names.container('hq-web')}:${HQ_WEB_PORT}`

function database(names: InstallNames, role: string, db: string, password: string, volume: string, installation: Installation) {
  return {
    image: POSTGRES_IMAGE,
    pull_policy: 'never',
    container_name: names.container(`${role}-db`),
    environment: { POSTGRES_DB: db, POSTGRES_USER: 'postgres', POSTGRES_PASSWORD: password },
    volumes: [`${volume}:/var/lib/postgresql/data`],
    networks: ['internal'],
    healthcheck: { test: ['CMD-SHELL', 'pg_isready -U postgres'], interval: '5s', timeout: '5s', retries: 10 },
    restart: 'unless-stopped',
    // No version: its image is the pinned Postgres, the same in every release, and a changed label would make compose
    // recreate the database at each upgrade.
    labels: labels(names, role, installation),
  }
}

/**
 * The version a container runs as, for `docker inspect`; none for a development build. A label is no part of an image,
 * so it moves no content key.
 */
export const versionLabel = (names: Pick<InstallNames, 'label'>, version: string): Record<string, string> =>
  (isPublishedVersion(version) ? { [names.label('version')]: version } : {})

/** Its role, and the installation's published ports and agent range, which another installation's check reads. */
export function labels(names: InstallNames, role: string, installation: Installation, version?: string): Record<string, string> {
  return { [names.label('role')]: role, [names.label('managed-by')]: 'host', ...installationLabels(names, installation), ...(version ? versionLabel(names, version) : {}) }
}

/**
 * The pattern live apps' addresses are made from, which hq-server builds them by, the relay answers and hq-web passes
 * on; empty, live apps are off. An app's cookies and its entry need a secure context: HQ at an https address has them
 * at its preview domain, and HQ at a loopback http address under `preview.localhost` on its own port, which browsers
 * resolve to the machine and treat as secure, for the machine's own browser. A bare network address has none.
 */
export function previewPatternOf(hq: Pick<HqSettings, 'address' | 'previewDomain'>): string {
  if (hq.address.startsWith('https://')) return hq.previewDomain ? previewPatternForDomain(hq.previewDomain) : ''
  if (!hq.address.startsWith('http://') || !isLocalAddress(hq.address)) return ''
  // A plain http address is published on the port it names.
  return previewPatternForLoopback(Number(new URL(hq.address).port || 80)) ?? ''
}

/** HQ's published port, which only `installation.json` holds. */
export function hqPortOf(installation: Installation): number {
  if (installation.ports.hq === null) throw new Error("HQ's published port is not recorded in installation.json.")
  return installation.ports.hq
}

/**
 * hq's relay (adr-0153) carries the bytes of every file a browser opens: a site's, and hq's own uploads and
 * conversations' files, which it reads from the folders of hq's storage volume that hold them, each mounted read-only
 * and nothing else of the volume (`relayStorage.ts`). It dials hq-server on the private network, is reached by
 * hq-web alone, and publishes nothing: hq-web sends it the tickets (on the files address, or under the bare
 * prefix on HQ's own) and the line sites dial.
 */
function relayService(names: InstallNames, hq: HqSettings, secrets: InstallSecrets, installation: Installation) {
  return {
    image: image(hq, 'relay'),
    pull_policy: 'never',
    container_name: names.container('relay'),
    environment: {
      RELAY_HQ_ADDRESS: `http://hq-server:${SERVICE_PORTS.hq.server}`,
      HQ_RELAY_SECRET: secrets.relaySecret,
      HQ_URL: hq.address,
      FILES_ORIGIN: hq.filesOrigin ?? '',
      PREVIEW_PATTERN: previewPatternOf(hq),
      RELAY_PORT: String(SERVICE_PORTS.relay.server),
      ...relayStorageEnv(),
      // A demo's relay serves every file as a download, so a visitor's upload never shows as a page.
      ...demoEnv(installation),
    },
    volumes: relayStorageVolumes('storage'),
    networks: ['internal'],
    depends_on: {
      'hq-server': { condition: 'service_started' },
      [STORAGE_FOLDERS_SERVICE]: { condition: 'service_completed_successfully' },
    },
    healthcheck: {
      test: ['CMD', 'node', '-e', `fetch('http://127.0.0.1:${SERVICE_PORTS.relay.server}/health').then(r => process.exit(r.status === 200 ? 0 : 1), () => process.exit(1))`],
      interval: '10s', timeout: '5s', retries: 5, start_period: '10s',
    },
    restart: 'unless-stopped',
    labels: labels(names, 'hq', installation, hq.version),
  }
}

/**
 * `machineName`: this machine's, which HQ names its own site after. A label only. `cloud`: on a machine Agenthix Cloud
 * runs, HQ is told so, and talks to the same Cloud as this host service. `subnets`: each network's, from
 * `chooseSubnets` (compose/subnets.ts), given to every network a project makes rather than one an external.
 * `installation`: what it publishes hq-web on, and the labels every container carries.
 */
export function hqProject(
  names: InstallNames, hq: HqSettings, secrets: InstallSecrets, machineName: string, subnets: InstallSubnets,
  installation: Installation, cloud: CloudSettings | null = cloudSettings(),
) {
  const dbUrl = `postgresql://postgres:${secrets.hqDbPassword}@hq-db:${CONTAINER_DATABASE_PORT}/${names.hqDatabase}`
  // A version published before the relay (`partsOfVersion.ts`) runs as its own host service ran it: hq-server serves
  // the files itself, and hq-web takes the preview setting of its day, empty, so live apps are off.
  const relayed = hasPart('relay', hq.version)
  return withDemoLogs(installation, {
    name: names.hqProject,
    services: {
      'hq-db': database(names, 'hq', names.hqDatabase, secrets.hqDbPassword, 'db_data', installation),
      'hq-server': {
        image: image(hq, 'hq-server'),
        pull_policy: 'never',
        container_name: names.container('hq-server'),
        environment: {
          PORT: String(SERVICE_PORTS.hq.server),
          DATABASE_URL: dbUrl,
          WASP_SERVER_URL: hq.address,
          WASP_WEB_CLIENT_URL: hq.address,
          HQ_STORAGE_ROOT: '/hq-storage',
          HQ_TRUSTED_PROXIES: String(hq.trustedProxies),
          JWT_SECRET: secrets.jwtSecret,
          SECRETS_MASTER_KEY: secrets.hqMasterKey,
          HQ_PAIRING_SECRET: secrets.pairingSecret,
          HQ_CONSOLE_PAIRING_SECRET: secrets.consolePairingSecret,
          ...(relayed ? { HQ_RELAY_SECRET: secrets.relaySecret } : {}),
          HQ_MACHINE_NAME: machineName,
          HQ_CONTROL_SOCKET,
          FILES_ORIGIN: hq.filesOrigin ?? '',
          ...(relayed ? { PREVIEW_PATTERN: previewPatternOf(hq) } : {}),
          ...(cloud ? { HQ_RUN_BY_CLOUD: 'true', [CLOUD_URL_SETTING]: cloud.url } : {}),
          ...versionEnv('APP_VERSION', hq.version),
          ...demoEnv(installation),
        },
        volumes: ['storage:/hq-storage'],
        networks: ['internal'],
        depends_on: { 'hq-db': { condition: 'service_healthy' } },
        restart: 'unless-stopped',
        labels: labels(names, 'hq', installation, hq.version),
      },
      ...(relayed ? {
        [STORAGE_FOLDERS_SERVICE]: storageFoldersService(names, image(hq, 'hq-server'), 'storage', labels(names, 'hq', installation, hq.version)),
        relay: relayService(names, hq, secrets, installation),
      } : {}),
      'hq-web': {
        image: image(hq, 'hq-web'),
        pull_policy: 'never',
        container_name: names.container('hq-web'),
        // hq-web's browser app takes HQ's address when it starts (adr-0111).
        environment: {
          HQ_URL: hq.address, HQ_TRUSTED_PROXIES: String(hq.trustedProxies), FILES_ORIGIN: hq.filesOrigin ?? '',
          ...(relayed ? { PREVIEW_PATTERN: previewPatternOf(hq) } : { PREVIEW_DOMAIN: '' }),
        },
        ports: [`${hq.bind}:${hqPortOf(installation)}:${HQ_WEB_PORT}`],
        networks: installation.cluster ? { internal: {}, edge: {}, link: { ipv4_address: hqWebAddress(names, subnets) } } : ['internal', 'edge', 'link'],
        ...LINK_NETWORK_CAPS,
        depends_on: ['hq-server'],
        restart: 'unless-stopped',
        labels: labels(names, 'hq', installation, hq.version),
      },
    },
    networks: {
      internal: { name: names.hqNetwork, ...ipam(subnets, names.hqNetwork) },
      edge: { name: names.edgeNetwork, ...ipam(subnets, names.edgeNetwork) },
      link: {
        name: names.hqLinkNetwork, ...ipam(subnets, names.hqLinkNetwork),
        // Docker keeps everything else on the machine off a container's own address. This opens the one network the
        // default site reaches hq-web on to the cluster's pods; an agent's network rules keep it off.
        ...(installation.cluster ? { driver_opts: { 'com.docker.network.bridge.trusted_host_interfaces': POD_BRIDGE } } : {}),
      },
    },
    volumes: { db_data: { name: names.hqDbVolume }, storage: { name: names.hqStorageVolume } },
  })
}

/** hq's default site, beside hq on the same machine, connected by the pairing secret (adr-0070). */
export function defaultSiteProject(
  names: InstallNames, site: SiteSettings, secrets: InstallSecrets, paths: MachinePaths, subnets: InstallSubnets, installation: Installation,
) {
  const hq = { hqUrl: defaultSiteHqUrl(names), credential: secrets.pairingSecret, onHqLinkNetwork: true }
  return siteProject(names, site, secrets, paths, hq, subnets, installation)
}

/** hq-web's address on HQ's link network, fixed so that a site in a cluster, which can't ask Docker for names, finds it. */
const hqWebAddress = (names: InstallNames, subnets: InstallSubnets) => subnets[names.hqLinkNetwork]!.replace(/\d+\/\d+$/, '250')

/**
 * A site, with how it reaches HQ. A site a Fleet Console added presents the credential this machine made for it the
 * way the default site presents the pairing secret, and joins no network of HQ's.
 */
export function siteProject(
  names: InstallNames, site: SiteSettings, secrets: InstallSecrets, paths: MachinePaths, hq: SiteConnection, subnets: InstallSubnets,
  installation: Installation,
) {
  // Recorded at the site's first install (`agentSlice.ts`): never a default, which another installation's agents may share.
  if (!installation.agentRange) throw new Error("No agent address range is recorded for this installation, so its site's compose file cannot be written.")
  const root = siteDataPath(paths)
  const internal = { name: names.siteNetwork, ...ipam(subnets, names.siteNetwork) }
  const { cluster } = installation
  const siteImage = (part: PublishedPart) => (cluster ? clusterImage(site, part) : image(site, part))
  return withDemoLogs(installation, {
    name: names.siteProject,
    services: {
      'site-db': database(names, 'site', names.siteDatabase, secrets.siteDbPassword, 'db_data', installation),
      site: {
        image: siteImage('site-server'),
        pull_policy: 'never',
        container_name: names.siteContainer,
        init: true,
        environment: {
          PORT: String(SITE_PORT),
          DATABASE_URL: `postgresql://postgres:${secrets.siteDbPassword}@${cluster ? databaseHost(names.siteProject) : 'site-db'}:${CONTAINER_DATABASE_PORT}/${names.siteDatabase}`,
          SITE_ROOT: root,
          SITE_CONTAINER_NAME: names.siteContainer,
          AGENT_CONTAINER_ISOLATION: 'true',
          // The site names its agents, their labels and their group from it, as this service names everything.
          HOST_NAMESPACE: names.namespace,
          AGENT_NETWORK_RANGE: installation.agentRange,
          AGENT_IMAGE: siteImage('agent'),
          ...(hasPart('executor', site.version) ? { EXECUTOR_IMAGE: siteImage('executor') } : {}),
          ...(cluster && hasPart('computer', site.version) ? { COMPUTER_IMAGE: siteImage('computer') } : {}),
          HQ_URL: hq.hqUrl,
          HQ_PAIRING_SECRET: hq.credential,
          SECRETS_MASTER_KEY: secrets.siteMasterKey,
          HOST_FIGURES_SOCKET: `${SITE_FIGURES_MOUNT}/figures.sock`,
          ...versionEnv('APP_VERSION', site.version),
          ...demoEnv(installation),
          ...(cluster ? { [CLUSTER_ENV.machine]: cluster.machine, [CLUSTER_ENV.machines]: cluster.address, [CLUSTER_ENV.siteAddress]: CLUSTER_SITE_ADDRESS } : {}),
        },
        volumes: [
          // The data folder at the same path inside and out: the Docker the site drives resolves agent mounts on the machine.
          `${root}:${root}`,
          // A demo's site starts no agent container (its runs are scripted), so it is never given the machine's Docker.
          ...(installation.demo ? [] : ['/var/run/docker.sock:/var/run/docker.sock']),
          `figures:${SITE_FIGURES_MOUNT}:ro`,
        ],
        extra_hosts: ['host.docker.internal:host-gateway'],
        networks: hq.onHqLinkNetwork ? ['internal', 'link'] : ['internal'],
        ...(hq.onHqLinkNetwork ? LINK_NETWORK_CAPS : {}),
        depends_on: { 'site-db': { condition: 'service_healthy' } },
        restart: 'unless-stopped',
        labels: labels(names, 'site', installation, site.version),
      },
    },
    networks: hq.onHqLinkNetwork ? { internal, link: { name: names.hqLinkNetwork, external: true } } : { internal },
    // Read by this host service, not by compose: where these two run instead, and what they call hq by (cluster/sitePods.ts).
    ...(cluster ? { 'x-cluster': { machine: cluster.machine, root, hosts: hq.onHqLinkNetwork ? [{ name: names.container('hq-web'), address: hqWebAddress(names, subnets) }] : [] } satisfies ClusterPart } : {}),
    // The host service's own volume: compose neither creates nor removes it.
    volumes: { db_data: { name: names.siteDbVolume }, figures: { name: names.hostFiguresVolume, external: true } },
  })
}

function escapeDollars(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/\$/g, '$$$$')
  if (Array.isArray(value)) return value.map(escapeDollars)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, escapeDollars(v)]))
  }
  return value
}

export function composeJson(project: object): string {
  return `${JSON.stringify(escapeDollars(project), null, 2)}\n`
}
