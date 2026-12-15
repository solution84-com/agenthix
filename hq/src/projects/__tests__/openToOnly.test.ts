/**
 * "Open" is decided by one check (spaces spec S15, SR3): `projects/openTo.ts`. This keeps it that way across every
 * module's source: no `OPEN` access level in a comparison or a query anywhere else. A type union and a list of
 * choices are allowed, and so is the `OPEN` state of a proposal, a branch, a join or a socket (`state`, `readyState`).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '../../../..')
const MODULES = ['hq/src', 'ui/src', 'core/src', 'site/src', 'console/src', 'console-web/src']
const THE_CHECK = 'hq/src/projects/openTo.ts'
/** The sample data and the tests' fixtures, which make open projects and ask about none. */
const SEEDS = ['hq/src/server/seed.ts', 'hq/src/demo/seed/organisation.ts', 'hq/src/test/factories.ts']

/** What may be compared with `OPEN`: a state, never an access level. */
const STATES = new Set(['state', 'readyState'])

const OPEN = `['"]OPEN['"]`
const COMPARED_LEFT = new RegExp(`(\\w+)\\s*[!=]==?\\s*${OPEN}`, 'g')
const COMPARED_RIGHT = new RegExp(`${OPEN}\\s*[!=]==?\\s*(?:\\w+\\.)*(\\w+)`, 'g')
/** A property given the value: a query's `where`, or a value built for one. Not a type union (`'OPEN' | …`). */
const AS_VALUE = new RegExp(`(\\w+)\\??\\s*:\\s*${OPEN}(?!\\s*\\|)`, 'g')
/** A query operator's value: judged by the field it is on (`state: { not: 'OPEN' }`). */
const OPERATORS = new Set(['not', 'equals'])
const UNDER_OPERATOR = new RegExp(`(\\w+)\\??\\s*:\\s*\\{\\s*(?:not|equals)\\s*:\\s*${OPEN}`, 'g')
const ACCESS_LIST = new RegExp(`accessLevel\\s*:\\s*\\{[^}]*${OPEN}`, 'g')
const OTHER = [new RegExp(`case\\s+${OPEN}`, 'g'), /\bProjectAccessLevel\.OPEN\b/g]

/** Every place in the text that tests an access level against `OPEN`. */
function openAccessTests(text: string): string[] {
  const found: string[] = []
  for (const re of [COMPARED_LEFT, COMPARED_RIGHT, AS_VALUE, UNDER_OPERATOR]) {
    for (const m of text.matchAll(re)) if (!STATES.has(m[1]) && !OPERATORS.has(m[1])) found.push(m[0])
  }
  for (const re of [ACCESS_LIST, ...OTHER]) for (const m of text.matchAll(re)) found.push(m[0])
  return found
}

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return ['__tests__', 'node_modules', '.wasp', 'dist'].includes(name) ? [] : sources(full)
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : []
  })
}

describe('one check decides open (S15) @SR3 @SC-2311', () => {
  it('finds the forms an access test takes, and lets the rest be', () => {
    for (const hit of [
      "project.accessLevel === 'OPEN'",
      "p.accessLevel !== \"OPEN\"",
      "level == 'OPEN'",
      "'OPEN' === project.accessLevel",
      "where: { accessLevel: 'OPEN' }",
      "{ accessLevel: 'OPEN' as const, personalOwnerId: null }",
      "accessLevel: { in: ['OPEN', 'SPACE'] }",
      "accessLevel: { not: 'OPEN' }",
      "project: { accessLevel: { equals: 'OPEN' } }",
      "case 'OPEN':",
      'ProjectAccessLevel.OPEN',
    ]) expect(openAccessTests(hit), hit).not.toEqual([])
    for (const fine of [
      "accessLevel: 'OPEN' | 'PRIVATE' | 'SPACE'",
      "type ProjectAccessLevel = 'OPEN' | 'PRIVATE' | 'SPACE'",
      "const ACCESS_LEVELS = ['OPEN', 'SPACE', 'PRIVATE']",
      "where: { id: b.id, state: 'OPEN' }",
      "p.state === 'OPEN'",
      "state: { not: 'OPEN' }",
      "ws.readyState !== ws.OPEN",
      "const WORDS = { OPEN: 'Open', PRIVATE: 'Private' }",
    ]) expect(openAccessTests(fine), fine).toEqual([])
  })

  it('appears nowhere in source but the check itself', () => {
    const files = MODULES.flatMap(m => sources(path.join(ROOT, m)))
    expect(files.length).toBeGreaterThan(1000)
    const left = files
      .map(f => ({ rel: path.relative(ROOT, f).split(path.sep).join('/'), hits: openAccessTests(readFileSync(f, 'utf8')) }))
      .filter(f => f.hits.length > 0 && f.rel !== THE_CHECK && !SEEDS.includes(f.rel))
    expect(left).toEqual([])
  })
})
