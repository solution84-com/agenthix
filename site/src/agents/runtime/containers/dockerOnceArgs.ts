/** `openOnce`'s containers as Docker's arguments. Pure: it starts nothing. */
import { composeProjectLabelArgs, siteIdLabelArgs } from '../containerLabels'
import { agentNetworkName } from '../containerNetwork'
import { ipv6OffArgs } from '../ipv6Off'
import type { OnceAsk, OnceFolder, OnceKind, OnceMemoryFolder, OnceNetwork } from './openOnce'

const MIB = 1024 ** 2

const HARDENING = {
  noCapability: () => ['--cap-drop', 'ALL'],
  noNewPrivileges: () => ['--security-opt', 'no-new-privileges'],
  readOnlyRoot: () => ['--read-only'],
  ipv6Off: ipv6OffArgs,
  noOutputKept: () => ['--log-driver', 'none'],
  // Docker's own default, said.
  noRestart: () => ['--restart', 'no'],
  init: () => ['--init'],
}
type Hardening = keyof typeof HARDENING

type Way = {
  /** Docker removes it as it ends. */
  removedByDocker: boolean
  /** `mount` refuses a source that is not there; `volume` makes it, owned by root. */
  folder: (f: OnceFolder) => string[]
  /** The command takes the place of the image's entrypoint. */
  overEntrypoint?: true
  labelled?: 'siteOnly'
  /** What it does without today, and should not. */
  lacks: readonly (Hardening | 'noSwap')[]
}

const volume = (f: OnceFolder) => ['-v', `${f.source}:${f.target}:${f.readOnly ? 'ro' : 'rw'}`]
const mount = (f: OnceFolder) => ['--mount', `type=bind,source=${f.source},target=${f.target}${f.readOnly ? ',readonly' : ''}`]

const WAYS: Record<OnceKind, Way> = {
  executor: { removedByDocker: false, folder: volume, lacks: [] },
  'egress-proxy': { removedByDocker: false, folder: volume, lacks: [] },
  'commit-helper': { removedByDocker: true, folder: mount, overEntrypoint: true, lacks: [] },
  'claude-login': { removedByDocker: true, folder: volume, overEntrypoint: true, lacks: [] },
  'landlock-check': {
    removedByDocker: true, folder: volume, labelled: 'siteOnly',
    lacks: ['noCapability', 'noNewPrivileges', 'readOnlyRoot', 'ipv6Off', 'noOutputKept', 'noRestart', 'init', 'noSwap'],
  },
}

const size = (bytes: number) => (Number.isInteger(bytes / MIB) ? `${bytes / MIB}m` : String(Math.floor(bytes)))

function memoryFolder(f: OnceMemoryFolder): string[] {
  const whose = f.owner === 'everyone' ? 'mode=1777' : `mode=0700,uid=${f.owner},gid=${f.owner}`
  // Docker mounts one `noexec` unless told otherwise.
  return ['--tmpfs', `${f.target}:rw,${f.programs ? 'exec' : 'noexec'},nosuid,nodev,size=${size(f.bytes)},${whose}`]
}

export function onceNetworkArgs(network: OnceNetwork, name: string): string[] {
  switch (network.kind) {
    case 'none': return ['--network', 'none']
    case 'outside': return ['--network', agentNetworkName(name)]
    // No search domain: a short name is never sent out with the machine's domain on it.
    case 'proxied': return ['--network', network.network, '--dns', network.proxy, '--dns-search', '.']
    case 'proxy': return [
      '--network', network.network, '--ip', network.address,
      ...(network.nameServers ?? []).flatMap(a => ['--dns', a]),
      // An unprivileged user binds the approved ports and DNS's own, below 1024, without a capability.
      '--sysctl', 'net.ipv4.ip_unprivileged_port_start=0',
    ]
  }
}

/** `clientEnv` is the docker client's own environment, which hands over what the arguments only name. */
export function onceArgs(ask: OnceAsk): { args: string[]; clientEnv: Record<string, string> } {
  const way = WAYS[ask.kind]
  const { memoryBytes, processes, cpus } = ask.limits
  const clientEnv = { ...ask.hiddenEnv }
  const [program = '', ...rest] = ask.command
  const args = [
    // The proxy joins a second network before it starts.
    ask.network.kind === 'proxy' ? 'create' : 'run',
    ...(ask.input === false ? [] : ['-i']),
    ...(way.removedByDocker ? ['--rm'] : []),
    '--name', ask.name,
    ...Object.entries(ask.labels ?? {}).flatMap(([label, value]) => ['--label', `${label}=${value}`]),
    ...(way.labelled === 'siteOnly' ? siteIdLabelArgs() : composeProjectLabelArgs(ask.kind)),
    ...(ask.user === undefined ? [] : ['--user', `${ask.user}:${ask.user}`]),
    ...(Object.keys(HARDENING) as Hardening[]).filter(h => !way.lacks.includes(h)).flatMap(h => HARDENING[h]()),
    ...(ask.memoryFolders ?? []).flatMap(memoryFolder),
    ...(ask.folders ?? []).flatMap(way.folder),
    ...(ask.folder === undefined ? [] : ['-w', ask.folder]),
    ...(memoryBytes === undefined ? [] : ['--memory', size(memoryBytes)]),
    ...(memoryBytes === undefined || way.lacks.includes('noSwap') ? [] : ['--memory-swap', size(memoryBytes)]),
    ...(processes === undefined ? [] : ['--pids-limit', String(processes)]),
    ...(cpus === undefined ? [] : ['--cpus', String(cpus)]),
    ...onceNetworkArgs(ask.network, ask.name),
    ...Object.entries(ask.env ?? {}).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    ...Object.keys(clientEnv).flatMap(k => ['-e', k]),
    ...(way.overEntrypoint ? ['--entrypoint', program, ask.image, ...rest] : [ask.image, ...ask.command]),
  ]
  return { args, clientEnv }
}
