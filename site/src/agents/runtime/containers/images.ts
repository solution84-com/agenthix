/** The images this machine has. */
import { hereInCluster } from '../../cluster/here'
import { dockerWithin } from '../containerLifecycle'

/** The id of an image, by its name, digest or id. Rejects when this machine does not have it, or does not answer. */
export async function imageId(reference: string, timeoutMs: number): Promise<string> {
  // A cluster fetches an image as it starts one, so its name is all there is to know.
  if (hereInCluster()) return reference
  const { stdout } = await dockerWithin(['image', 'inspect', '--format', '{{.Id}}', reference], timeoutMs)
  return stdout.trim()
}
