import { hereInCluster } from '../../agents/cluster/here'
import { dockerWithin } from '../../agents/runtime/containerLifecycle'
import { agentImageName } from '../../agents/runtime/agentImage'
import { siteInDemoMode } from '../../demo/runtime/noContainers'

/** Can this machine run a container, and is its agent image here? `detail` is prose for an operator. */
export type SiteRuntimeCheckResult = {
  containerRuntime: 'available' | 'unavailable'
  /** Why, in prose, when it is unavailable; the runtime's version when it is. */
  detail: string
  agentImage: string
  imagePresent: boolean
}

const RUNTIME_CHECK_TIMEOUT_MS = 10_000

export interface RuntimeCheckDeps {
  docker?: (args: string[]) => Promise<{ stdout: string; stderr: string }>
  siteRoot?: string
  image?: string
}

/**
 * Two questions, answered separately and never merged: is there a container
 * runtime, and is the agent image on this machine. A working runtime with no
 * image is the ordinary first-boot state, and reporting it as "no runtime"
 * sends an operator to fix something that is not broken.
 *
 * Never throws. A missing runtime is an answer, not a fault — an exception
 * here would reach hq as a channel failure and be reported as "the site is
 * unreachable", which is a different and wrong thing to tell an operator.
 */
export async function runtimeCheck(deps: RuntimeCheckDeps = {}): Promise<SiteRuntimeCheckResult> {
  const docker = deps.docker ?? ((args: string[]) => dockerWithin(args, RUNTIME_CHECK_TIMEOUT_MS))
  const image = deps.image ?? agentImageName()

  // The demo's runs are scripted and need no container runtime; asking Docker would report a site that works as broken.
  if (siteInDemoMode()) return { containerRuntime: 'available', detail: 'scripted runs, no containers', agentImage: image, imagePresent: true }

  const here = deps.docker ? null : hereInCluster()
  if (here) {
    return here.api.call<{ gitVersion: string }>('GET', '/version', { timeoutMs: RUNTIME_CHECK_TIMEOUT_MS }).then(
      // The host service fetches the site's images before it starts the site, and the cluster fetches one that is gone.
      ({ gitVersion }) => ({ containerRuntime: 'available', detail: gitVersion, agentImage: image, imagePresent: true }),
      (err: unknown) => ({ containerRuntime: 'unavailable', detail: err instanceof Error ? err.message : String(err), agentImage: image, imagePresent: false }))
  }

  try {
    const { stdout } = await docker(['version', '--format', '{{.Server.Version}}'])
    let imagePresent = false
    try {
      // `image ls` does not match a digest-pinned name (`name@sha256:…`); `inspect` does.
      const listed = await docker(['image', 'inspect', '--format', '{{.Id}}', image])
      imagePresent = listed.stdout.trim().length > 0
    } catch {
      imagePresent = false
    }
    return {
      containerRuntime: 'available',
      detail: stdout.trim() || 'running',
      agentImage: image,
      imagePresent,
    }
  } catch (err) {
    return {
      containerRuntime: 'unavailable',
      detail: err instanceof Error ? err.message : String(err),
      agentImage: image,
      imagePresent: false,
    }
  }
}
