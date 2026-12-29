/**
 * Whether this machine's kernel can contain an agent's commands (spec "Keeping
 * the gate whole", item 3): the launcher every command runs through needs
 * Landlock ABI 6 (Linux 6.12) to keep a command from signalling or tracing the
 * harness. On an older kernel the site runs no agent command at all.
 *
 * The ABI is the host kernel's, so one answer holds for every container and
 * for the life of the process. It is asked once at startup and again, from the
 * first container that needs it, if startup could not ask (no image yet, the
 * daemon not up). Until it is known to be enough, nothing is started: a failed
 * check refuses, it never assumes.
 */
import type { ChildProcess } from 'node:child_process'
import { LANDLOCK_ABI_COMMAND, LANDLOCK_REQUIRED_ABI, landlockAbiSufficient, parseLandlockAbi } from '@agenthix/core'
import { Logger } from '../../server/utils/logger'
import { within } from './containerLifecycle'
import { containers, type Containers, type Output } from './containers'
import { openOnce, type OpenOnce } from './containers/openOnce'
import { siteNamespace } from './containerLabels'
import { agentImageName } from './agentImage'

const logger = new Logger('landlockCheck')

const CHECK_TIMEOUT_MS = 30_000

let knownAbi: number | null = null

function refusal(abi: number): Error {
  return new Error(
    `This machine's kernel cannot contain an agent's commands (Landlock ABI ${abi}; ` +
    `${LANDLOCK_REQUIRED_ABI} or later is needed, Linux 6.12), so no agent command is run.`,
  )
}

async function answered(asked: Promise<Output>): Promise<number> {
  const { stdout } = await asked
  const abi = parseLandlockAbi(stdout)
  if (abi === null) throw new Error(`The command launcher gave no Landlock ABI (${stdout.trim().slice(0, 80) || 'no output'})`)
  knownAbi = abi
  return abi
}

/** What a command that reads nothing wrote, once it has ended. Rejects when it failed. */
function outputOf(child: ChildProcess): Promise<Output> {
  return new Promise((resolve, reject) => {
    const said = { stdout: '', stderr: '' }
    for (const stream of ['stdout', 'stderr'] as const) child[stream]!.setEncoding('utf8').on('data', (d: string) => { said[stream] += d })
    child.on('error', reject)
    child.on('close', code => (code === 0 ? resolve(said) : reject(new Error(`it ended with ${code}: ${said.stderr.trim()}`))))
    child.stdin!.on('error', () => {})
    child.stdin!.end()
  })
}

/**
 * At startup, from a throwaway container of the image. Logs its answer and never throws. The container has a name
 * of the install's namespace and the site's label, and is removed by that name before the check and after a failed
 * one, since a deadline abandons the command rather than stopping the container it started.
 */
export async function checkLandlockAtStartup(on: Containers = containers(), open: OpenOnce = openOnce): Promise<void> {
  const image = agentImageName()
  const name = `${siteNamespace()}-landlock-check`
  const remove = () => on.remove(name, CHECK_TIMEOUT_MS).catch(() => {})
  await remove()
  try {
    const child = open({ kind: 'landlock-check', name, image, command: LANDLOCK_ABI_COMMAND, input: false, limits: {}, network: { kind: 'none' } })
    const abi = await answered(within(outputOf(child), CHECK_TIMEOUT_MS, name))
    if (landlockAbiSufficient(abi)) logger.info(`[landlock] kernel ABI ${abi}: agent commands can be contained`)
    else logger.error(`[landlock] ${refusal(abi).message}`)
  } catch (err) {
    await remove()
    logger.warn(`[landlock] could not ask the kernel's Landlock ABI at startup (${err instanceof Error ? err.message : String(err)}); asking again before the first agent command`)
  }
}

/** Throws unless agent commands can be contained on this machine; asks in `containerName` if not yet known. */
export async function requireLandlock(containerName: string, on: Containers = containers()): Promise<void> {
  const abi = knownAbi ?? await answered(on.run(containerName, LANDLOCK_ABI_COMMAND, { timeoutMs: CHECK_TIMEOUT_MS }))
  if (!landlockAbiSufficient(abi)) throw refusal(abi)
}

export function resetLandlockCheckForTests(): void {
  knownAbi = null
}
