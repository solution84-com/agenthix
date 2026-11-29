/**
 * The gate's rule for the harness's own file tools over run staging (runStaging.ts, adr-0173): the runner's run
 * staging holds every conversation's staged skills and every session's pinned memory, so it is a protected root
 * (harnessPathRule.ts), and a run's read-only tools may read there only what was staged for it — its conversation's
 * skills, which each adapter names, and its own session's pinned memory file — judged as written and as resolved.
 *
 * In a container the root is `/run/staging`, which the container's protected roots already name. On this machine it
 * is the whole of `run-staging/`, every runner's, which nothing of a run's own lives above.
 */
import path from 'node:path'
import { RUN_STAGING_CONTAINER_DIR, runStagingRoot } from './harnessHomes'
import { RUN_STAGING_PINNED_MEMORY } from './runStagingFolders'
import { PINNED_MEMORY_FILENAME } from './pinnedMemoryFiles'
import type { HarnessPathPolicy } from './harnessPathRule'
import type { RunContext } from './types'

/** As pinnedMemoryFiles.ts names a session's folder: one plain name. */
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/

/** The session's pinned memory file as the run sees it, or null for a session id that is not one plain name. */
export function ownPinnedMemoryFile(context: Pick<RunContext, 'sessionId' | 'runStaging'>, inContainer: boolean): string | null {
  if (!SESSION_ID.test(context.sessionId)) return null
  const visible = inContainer ? RUN_STAGING_CONTAINER_DIR : context.runStaging.visibleDir.split(path.sep).join('/')
  return path.posix.join(visible, RUN_STAGING_PINNED_MEMORY, context.sessionId, PINNED_MEMORY_FILENAME)
}

/** `policy` with the run staging protected and the run's own pinned memory file readable. */
export function withRunStagingRule(
  policy: HarnessPathPolicy,
  context: Pick<RunContext, 'sessionId' | 'runStaging'>,
  inContainer: boolean,
): HarnessPathPolicy {
  const root = inContainer ? RUN_STAGING_CONTAINER_DIR : runStagingRoot().split(path.sep).join('/')
  const pinned = ownPinnedMemoryFile(context, inContainer)
  return {
    ...policy,
    protectedRoots: policy.protectedRoots.includes(root) ? policy.protectedRoots : [...policy.protectedRoots, root],
    readableRoots: pinned ? [...policy.readableRoots, pinned] : policy.readableRoots,
  }
}
