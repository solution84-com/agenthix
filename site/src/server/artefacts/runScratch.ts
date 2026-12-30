/**
 * A run's scratch folder (storage spec section 8; artefacts spec section 4): where its artefacts' working copies are,
 * read-write, made for the run and removed when it ends, and not in the place's shared `container/`. It is the one
 * stated exception to a container's single storage bind.
 *
 * Laid out like run staging (`run-scratch/` beside `run-staging/`, one folder per runner and place), bound read-write
 * at `/run/scratch` into each of that runner's read-write containers. In it, one folder per conversation, and in that
 * the running turn's folder: `/run/scratch/<conversation id>/<run id>/`, and in that one folder per artefact. The bind
 * is a pure function of the container's key, as run staging's is, so it is not in the mount signature.
 *
 * Private to the run, kept so below the agent, not by convention:
 * - **Commands:** the launcher's Landlock rules (`site/docker/launcher/agenthix-contain.c`) keep all of
 *   `/run/scratch` out of a command but its own conversation's folder, named by the process tag every command carries
 *   (`SITE_SESSION`). One conversation's runs never overlap (runQueueKey.ts), and the conversation's folder is made
 *   afresh as each of them starts, so a command reaches only the running turn's working copies: a rule holds the
 *   folder it was made on, and a command left over from an earlier turn holds one that is gone.
 * - **The harness's own file tools:** the gate refuses every path under the scratch root but the run's own folder
 *   (`withRunScratch`, harnessPathRule.ts), as written and as resolved.
 *
 * A container whose role only reads has no scratch bind, and its runs no scratch folder: such a run has no write tool
 * to make or change a working copy with, and a read-write folder would be its one way to write (security rule 10).
 *
 * Another runner's containers (another person, or the project's own tasks) never have this folder.
 *
 * Only runs this site launched and that are still going have one: the registry below is filled when a run starts and
 * emptied when it ends, so a request for any other run is refused.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { getSiteRoot } from '../../agents/agentDiskPaths'
import { RUN_SCRATCH_CONTAINER_DIR, runStagingFor } from '../../agents/runtime/harnessHomes'
import type { ContainerKey } from '../../agents/runtime/containerTypes'
import type { HarnessPathPolicy } from '../../agents/runtime/harnessPathRule'
import { closeDir, openChildDir, openRoot, type Dir } from '../../agents/runtime/safeTree'
import { removeEntryIn } from '../../agents/runtime/homeFolder'
import { Logger } from '../utils/logger'

const logger = new Logger('RunScratch')

export { RUN_SCRATCH_CONTAINER_DIR }
const RUN_SCRATCH_DIRNAME = 'run-scratch'
const RUN_STAGING_DIRNAME = 'run-staging'

/** A runner's scratch root, as the site writes it: the same layout as its run staging, under `run-scratch/`. */
export function runScratchFor(key: ContainerKey): string {
  const staging = runStagingFor(key)
  const rel = path.relative(path.join(getSiteRoot(), RUN_STAGING_DIRNAME), staging)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Refusing a scratch folder outside run-scratch/')
  return path.join(getSiteRoot(), RUN_SCRATCH_DIRNAME, rel)
}

/** Whether a container of this key has scratch folders: only one whose role writes. */
const hasScratch = (key: ContainerKey): boolean => key.mode === 'rw'

/** The folder and where a container sees it, to write; none for a container whose role only reads. */
export function runScratchMounts(key: ContainerKey): { hostDir: string; containerDir: string }[] {
  return hasScratch(key) ? [{ hostDir: runScratchFor(key), containerDir: RUN_SCRATCH_CONTAINER_DIR }] : []
}

/** The docker bind for `docker run`'s argv. */
export const runScratchMountArgs = (key: ContainerKey): string[] =>
  runScratchMounts(key).flatMap(m => ['-v', `${m.hostDir}:${m.containerDir}:rw`])

/** Before `docker run`: the folder, so Docker never makes a missing source root-owned. */
export async function prepareRunScratch(key: ContainerKey): Promise<void> {
  if (hasScratch(key)) await fs.mkdir(runScratchFor(key), { recursive: true })
}

export type RunScratch = {
  /** The runner's scratch root as the site writes it: a folder only the site makes, never one a container can move. */
  serverRoot: string
  /** The same root as the run sees it. */
  visibleRoot: string
  /** The run's conversation, whose folder in the root holds the run's own: `<root>/<sessionId>/<run id>/`. */
  sessionId: string
}

const live = new Map<string, RunScratch>()

/** A plain id, safe as one folder name: a conversation's, a run's or an artefact's. */
export const isScratchName = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v)

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err))

/**
 * Called as a run starts: its conversation's folder is made afresh, and from then until the run ends hq may ask for
 * its working copies. Whatever stood there is removed first, a link unlinked and never followed: one conversation's
 * runs never overlap, so it is an earlier run's, and a command that earlier run left going holds a rule on that old
 * folder only. A run whose role only reads, an id that is not one plain name, or a folder that could not be made gets
 * no scratch, so every request for its working copies is refused. A run that goes on in a new container
 * (runRestart.ts) keeps the folder it has: its first container has ended by then.
 */
export async function registerRunScratch(runId: string, sessionId: string, key: ContainerKey): Promise<void> {
  if (!hasScratch(key) || !isScratchName(runId) || !isScratchName(sessionId)) return
  const serverRoot = runScratchFor(key)
  const its = live.get(runId)
  if (its?.sessionId === sessionId && its.serverRoot === serverRoot) return
  let root: Dir | null = null
  let conversation: Dir | null = null
  try {
    await fs.mkdir(serverRoot, { recursive: true })
    root = await openRoot(serverRoot)
    await removeEntryIn(root, sessionId)
    conversation = await openChildDir(root, sessionId, { create: true })
    if (!conversation) throw new Error('the folder was not made')
  } catch (err) {
    logger.warn(`could not make run ${runId}'s scratch folder: ${reason(err)}`)
    return
  } finally {
    if (conversation) await closeDir(conversation)
    if (root) await closeDir(root)
  }
  const visibleRoot = process.env.AGENT_CONTAINER_ISOLATION === 'true' ? RUN_SCRATCH_CONTAINER_DIR : serverRoot
  live.set(runId, { serverRoot, visibleRoot, sessionId })
}

/** The run's scratch, when it is a run of this site that is still going and of that session; null otherwise. */
export function runScratchOf(runId: string, sessionId: string): RunScratch | null {
  const s = live.get(runId)
  return s && s.sessionId === sessionId ? s : null
}

/** The run's own folder, relative to the scratch root: `<conversation id>/<run id>`. */
export const runFolderRel = (s: RunScratch, runId: string): string => `${s.sessionId}/${runId}`

/**
 * The gate's rule for the harness's own file tools, applied to `policy`: nothing under the run's scratch root but the
 * run's own folder, which every file tool may use, reading and writing. In a container the root is
 * `/run/scratch`, refused whether or not the run has a scratch folder; on this machine it is the runner's root.
 */
export function withRunScratch(policy: HarnessPathPolicy, runId: string, sessionId: string, inContainer: boolean): HarnessPathPolicy {
  const s = runScratchOf(runId, sessionId)
  const root = s ? s.visibleRoot : inContainer ? RUN_SCRATCH_CONTAINER_DIR : null
  if (!root) return policy
  return {
    ...policy,
    protectedRoots: policy.protectedRoots.includes(root) ? policy.protectedRoots : [...policy.protectedRoots, root],
    openRoots: s ? [...policy.openRoots, path.posix.join(s.visibleRoot, runFolderRel(s, runId))] : policy.openRoots,
  }
}

/**
 * Called as a run ends, on every path: it is forgotten, and its folder removed. The folder is reached from the
 * runner's scratch root, which only the site makes, through its conversation's folder opened with no link followed;
 * removing it removes a link standing there, never what it points at.
 */
export async function releaseRunScratch(runId: string): Promise<void> {
  const s = live.get(runId)
  live.delete(runId)
  if (!s || !isScratchName(runId)) return
  let root: Dir | null = null
  let conversation: Dir | null = null
  // Awaited inside the try, so a throw of any kind is caught: the run's cleanup goes on to its credential after this.
  try {
    root = await openRoot(s.serverRoot)
    conversation = await openChildDir(root, s.sessionId)
    if (conversation) await removeEntryIn(conversation, runId)
  } catch (err) {
    logger.warn(`could not remove run ${runId}'s scratch folder: ${reason(err)}`)
  } finally {
    if (conversation) await closeDir(conversation)
    if (root) await closeDir(root)
  }
}

/** For tests: forgets every run. */
export function forgetRunScratch(): void {
  live.clear()
}
