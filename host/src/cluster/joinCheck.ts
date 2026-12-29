/**
 * Whether a machine may join a Site. By its kernel: an agent's commands are contained by Landlock at a version Linux
 * 6.12 brought (core's landlock), so a machine with an older one is refused before anything is installed on it. And by
 * its processor: a Site's images, and what its agents build, are for one type.
 */
import { LANDLOCK_REQUIRED_LINUX } from '@agenthix/core'

/** Why a machine running this kernel (`uname -r`) can't join; null when it can. */
export function kernelRefusal(release: string): string | null {
  const required = LANDLOCK_REQUIRED_LINUX.split('.').map(Number)
  const m = /^(\d+)\.(\d+)/.exec(release.trim())
  if (!m) return `This machine's Linux version could not be read ("${release.trim().slice(0, 60)}"), so it can't join the Site.`
  const [major, minor] = [Number(m[1]), Number(m[2])]
  if (major > required[0]! || (major === required[0] && minor >= required[1]!)) return null
  return `This machine runs Linux ${m[0]}. A Site's machine needs Linux ${LANDLOCK_REQUIRED_LINUX} or later, which is what keeps an agent's ` +
    'commands apart from the rest of its container. Upgrade its system (Ubuntu 26.04 and Debian 13 have a new enough one), then add it again.'
}

const PROCESSORS: Record<string, string> = { x86_64: 'x86-64', aarch64: 'ARM, 64-bit' }
const processorName = (machine: string) => PROCESSORS[machine] ?? (machine.slice(0, 60) || 'unknown')

/** Why a machine of this processor type (`uname -m`) can't join a Site whose machines have another; null when it can. */
export function processorRefusal(joining: string, site: string): string | null {
  if (joining === site) return null
  return `This machine's processor is ${processorName(joining)}, and the Site's machines are ${processorName(site)}. ` +
    "A Site's machines all have the same type. Add this one as a Site of its own instead."
}
