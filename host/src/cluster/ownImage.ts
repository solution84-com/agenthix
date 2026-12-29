import { checkTrusted, isDevelopmentBuild } from '../images/images'
import { imageRef, pinnedRef, versionedRef } from '../images/published'
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'

/**
 * This host service's own image, for the parts of the cluster that run from it: by version and content, which only a
 * published one has. A development build's is the one built on the machine.
 */
export async function ownImage(ctx: Context): Promise<string> {
  const version = ctx.machine.hostServiceVersion
  const ref = imageRef('host', version)
  if (isDevelopmentBuild(version)) return ref
  const check = await checkTrusted(ctx.signatures, ref, version)
  if (check.kind !== 'signed') throw new Refusal('unsigned_image', `The signature of ${ref} could not be checked, so the Site's cluster was not given what runs from it.`)
  return versionedRef(pinnedRef(ref, check.digest), version)
}
