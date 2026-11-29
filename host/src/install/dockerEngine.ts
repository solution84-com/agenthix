/**
 * No HQ on a Docker Engine that cannot start it: hq's relay is given single folders of hq's storage volume
 * (`compose/relayStorage.ts`), which an engine mounts only from Docker Engine 26.0 (API 1.45). So `install`, an
 * upgrade of HQ and a restore of HQ ask the engine before anything is fetched, stopped or written, and refuse below
 * it, saying what was found, what is needed and the fix. A version of HQ without a relay is not asked about.
 */
import { Refusal } from '../owner/results'
import { engineRefusal, type EngineCheckFor } from '../cli/messages'
import { hasPart } from '../images/partsOfVersion'
import type { Context } from '../service/context'

export const ENGINE_NEEDED = { version: '26.0', apiVersion: '1.45' } as const

/** Whether an API version (`1.45`) is the one needed or later. */
export function engineApiSufficient(apiVersion: string): boolean {
  const [major, minor] = apiVersion.split('.').map(Number)
  const [needMajor, needMinor] = ENGINE_NEEDED.apiVersion.split('.').map(Number)
  if (!Number.isInteger(major) || !Number.isInteger(minor)) return false
  return major > needMajor || (major === needMajor && minor >= needMinor)
}

/** Refuses, changing nothing, unless this machine's Docker Engine can start HQ at `hqVersion`. */
export async function refuseOldEngine(ctx: Context, hqVersion: string, checkFor: EngineCheckFor): Promise<void> {
  if (!hasPart('relay', hqVersion)) return
  const found = await ctx.docker.engine()
  if (found && engineApiSufficient(found.apiVersion)) return
  throw new Refusal('failed', engineRefusal({ for: checkFor, found, needed: ENGINE_NEEDED }))
}
