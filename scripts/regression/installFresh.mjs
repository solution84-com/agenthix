// Whether a release is on the other side of a line that is installed fresh, not upgraded to: the host service's
// INSTALL_FRESH_LINES (host/src/upgrades/installFresh.ts), read from its source so the list is never copied here. The
// host service refuses an upgrade from before such a line to it or past it, so the upgrade test, which would upgrade the
// newest release to this tree, has nothing to prove when this tree lists a line the release is before: the tree is on
// or past that line. Like a migration squash, the installation is reinstalled, not upgraded, so the test skips.
//
//   node scripts/regression/installFresh.mjs <release>    prints the skip line when the release is before a line the
//                                                         tree installs fresh, nothing when not; exits non-zero only
//                                                         when it cannot tell
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SOURCE = 'host/src/upgrades/installFresh.ts'

/** The lines the source lists, such as ['0.2'], or a throw when it lists none it can read. */
export function freshLines(source) {
  const list = /INSTALL_FRESH_LINES\s*=\s*\[([^\]]*)\]/.exec(source)
  if (!list) throw new Error(`${SOURCE} has no INSTALL_FRESH_LINES list this script can read.`)
  const lines = [...list[1].matchAll(/'(\d+)\.(\d+)'/g)].map((m) => `${m[1]}.${m[2]}`)
  if (lines.length === 0 && /\S/.test(list[1])) throw new Error(`${SOURCE} lists lines this script cannot read: ${list[1].trim()}`)
  return lines
}

/** A release's line, from `v0.1.0-alpha.6` or `0.1.0`: its major and minor, or null. */
function lineOf(release) {
  const m = /^v?(\d+)\.(\d+)\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/.exec(release)
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** The first listed line the release is before, or null when it is on or past every one. */
export function lineAfter(release, lines) {
  const at = lineOf(release)
  if (!at) return null
  return lines.find((line) => {
    const [major, minor] = line.split('.').map(Number)
    return at[0] < major || (at[0] === major && at[1] < minor)
  }) ?? null
}

export function skipLine(release, line) {
  return `Skipped: ${line} is installed fresh, not upgraded to (${SOURCE}), and ${release} is before it. An installation of ${release} is reinstalled, not upgraded.`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const release = process.argv[2]
  if (!release || !lineOf(release)) {
    console.error('Usage: node scripts/regression/installFresh.mjs <release, such as v0.1.0>')
    process.exit(2)
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const line = lineAfter(release, freshLines(readFileSync(join(root, SOURCE), 'utf8')))
  if (line) console.log(skipLine(release, line))
}
