/**
 * The container a workflow step runs in (workflows spec part 2, *How an executor container is started*), and the
 * values it is handed. Pure: it reads nothing and starts nothing.
 *
 * The step's secrets and the run's parameters are never on this machine's disk, on a command line or in the
 * container's environment. They go as one small tar archive on the container's standard input, which its first
 * command unpacks into two tmpfs folders, `/run/secrets` and `/run/params`, before it replaces itself with the step;
 * the step's own standard input is then empty. The workflow's variables are the container's
 * environment, and their values are not on a command line either.
 */
import { labelKey, siteNamespace } from '../agents/runtime/containerLabels'
import type { OnceAsk, OnceNetwork } from '../agents/runtime/containers/openOnce'
import { HARNESS_GIT_CONFIG } from '../agents/runtime/agentImage'
import type { WorkflowContainerLimits } from '@agenthix/core'
import { OUT_MOUNT, WORKFLOW_MOUNT } from './approvedFiles'

export const STEP_UID = 1001
export const SECRETS_MOUNT = '/run/secrets'
export const PARAMS_MOUNT = '/run/params'
const STEP_HOME = '/tmp/home'
const MIB = 1024 ** 2

export const runLabel = () => labelKey('workflow-run')

/**
 * Every git a step runs, with no hook and no file-system monitor: the workspace's repositories are the agents', so what they name is not run by a step, which may hold secrets. Given as command-line
 * settings through `GIT_CONFIG_PARAMETERS`, which outrank every configuration file, and which a script's own
 * `GIT_CONFIG_COUNT` or `-c` of other settings adds to rather than replaces. A step that names a hooks folder itself
 * with `-c` gets it: that is the approved command's own choice.
 */
export const STEP_GIT_PARAMETERS = HARNESS_GIT_CONFIG.map(setting => `'${setting}'`).join(' ')

/** `<namespace>-workflow-<run>-<step>`: found again by its label, so the name only has to be unique. */
export function stepContainerName(runId: string, index: number): string {
  return `${siteNamespace()}-workflow-${runId}-${index}`
}

/**
 * What runs first in the container: unpack the values from standard input into the two tmpfs folders, close
 * standard input, make the home folders on `/tmp`, then become the step. The step's command is `$1`, an argument,
 * never pasted into this text.
 */
export const STEP_BOOTSTRAP = [
  'set -eu',
  'umask 077',
  `tar -x -o -f - -C /run || { echo "The site could not hand this step its values." >&2; exit 97; }`,
  'exec </dev/null',
  'mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$GH_CONFIG_DIR"',
  'exec bash --noprofile --norc -eo pipefail -c "$1"',
].join('\n')

export type StepContainerSpec = {
  runId: string
  index: number
  /** The image id to start, `sha256:…`. */
  image: string
  workflowDir: string
  outDir: string
  snapshotDir: string
  /** The agent's path to the workspace: where the snapshot is bound and the step starts. */
  workdir: string
  /** A step that holds a secret has the snapshot read-only. */
  readOnlyWorkspace: boolean
  limits: WorkflowContainerLimits
  network: OnceNetwork
  variables: Record<string, string>
  /** The run's repository, when hq connected one: every step gets its name and address, which no variable may set. */
  github: { repository: string; cloneUrl: string } | null
  command: string
}

export function stepAsk(s: StepContainerSpec): OnceAsk {
  const env: Record<string, string> = {
    HOME: STEP_HOME,
    XDG_CONFIG_HOME: `${STEP_HOME}/.config`,
    GH_CONFIG_DIR: `${STEP_HOME}/.config/gh`,
    GIT_CONFIG_PARAMETERS: STEP_GIT_PARAMETERS,
    ...(s.github ? { GITHUB_REPOSITORY: s.github.repository, GITHUB_REPOSITORY_URL: s.github.cloneUrl } : {}),
  }
  return {
    kind: 'executor',
    name: stepContainerName(s.runId, s.index),
    labels: { [runLabel()]: s.runId, [labelKey('workflow-step')]: String(s.index) },
    image: s.image,
    command: ['bash', '-c', STEP_BOOTSTRAP, 'step', s.command],
    user: STEP_UID,
    folder: s.workdir,
    folders: [
      { source: s.workflowDir, target: WORKFLOW_MOUNT, readOnly: true },
      { source: s.outDir, target: OUT_MOUNT, readOnly: false },
      { source: s.snapshotDir, target: s.workdir, readOnly: s.readOnlyWorkspace },
    ],
    memoryFolders: [
      // It may hold programs a build makes and runs (push-bundle's askpass among them), so it alone allows running them.
      { target: '/tmp', bytes: 256 * MIB, programs: true, owner: 'everyone' },
      { target: SECRETS_MOUNT, bytes: 64 * MIB, programs: false, owner: STEP_UID },
      { target: PARAMS_MOUNT, bytes: 8 * MIB, programs: false, owner: STEP_UID },
    ],
    limits: { memoryBytes: s.limits.memoryMb * MIB, processes: s.limits.processes, cpus: s.limits.cpus },
    env,
    hiddenEnv: Object.fromEntries(Object.entries(s.variables).filter(([name]) => !(name in env)).sort(([a], [b]) => (a < b ? -1 : 1))),
    network: s.network,
  }
}

/**
 * The tar archive (POSIX ustar) a step's values travel in: `secrets/<NAME>` and `params/<name>`, each read-only to
 * the step's user, no folder entries, so unpacking never touches `/run` itself.
 */
export function valuesArchive(secrets: Record<string, Uint8Array>, params: Record<string, string>): Buffer {
  const parts: Buffer[] = []
  for (const [name, bytes] of Object.entries(secrets)) parts.push(...tarEntry('secrets', name, Buffer.from(bytes)))
  for (const [name, value] of Object.entries(params)) parts.push(...tarEntry('params', name, Buffer.from(value, 'utf8')))
  parts.push(Buffer.alloc(1024))
  return Buffer.concat(parts)
}

function tarEntry(prefix: string, name: string, body: Buffer): Buffer[] {
  if (!/^[A-Za-z0-9_]{1,100}$/.test(name)) throw new Error('A value name the archive cannot hold.')
  const h = Buffer.alloc(512)
  const put = (s: string, at: number, len: number) => h.write(s, at, len, 'ascii')
  const octal = (n: number, len: number) => n.toString(8).padStart(len - 1, '0') + '\0'
  put(name, 0, 100)
  put(octal(0o400, 8), 100, 8)
  put(octal(STEP_UID, 8), 108, 8)
  put(octal(STEP_UID, 8), 116, 8)
  put(octal(body.length, 12), 124, 12)
  put(octal(0, 12), 136, 12)
  put('        ', 148, 8)
  put('0', 156, 1)
  put('ustar\0', 257, 6)
  put('00', 263, 2)
  put(prefix, 345, 155)
  let sum = 0
  for (const b of h) sum += b
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8)
  const pad = (512 - (body.length % 512)) % 512
  return [h, body, Buffer.alloc(pad)]
}
