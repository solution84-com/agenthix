/**
 * The lines an installation is installed again for, never upgraded into: a release whose changelog says "install
 * fresh", because what the line before it stored is not carried forward (docs/architecture/versioning.md, Stored
 * data). An upgrade from a version before one of them to it or past it is refused before anything changes
 * (`rules.ts`), and is never offered as ready (`status.ts`, `operations.ts`).
 *
 * - 0.2: a place's files are kept in a new shape on its site, and nothing moves them from 0.1's; its migration also
 *   drops task attachments with their rows.
 */
import { parseVersion } from './versions'

export const INSTALL_FRESH_LINES = ['0.2'] as const

const lineKey = (v: string): number | null => {
  const p = parseVersion(v)
  return p ? p[0] * 1_000_000 + p[1] : null
}

/** The line installed fresh that an upgrade from `from` to `to` would cross; null when it crosses none. */
export function freshLineCrossed(from: string, to: string): string | null {
  const a = lineKey(from)
  const b = lineKey(to)
  if (a === null || b === null) return null
  return INSTALL_FRESH_LINES.find(line => {
    const l = lineKey(`${line}.0`)!
    return a < l && l <= b
  }) ?? null
}
