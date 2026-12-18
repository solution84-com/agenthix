import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { freshLines, lineAfter, skipLine } from '../regression/installFresh.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const script = join(root, 'scripts', 'regression', 'installFresh.mjs')

test('reads the lines from the host service\'s source as it is @SC-2168', () => {
  const lines = freshLines(readFileSync(join(root, 'host/src/upgrades/installFresh.ts'), 'utf8'))
  assert.ok(lines.length > 0)
  for (const line of lines) assert.match(line, /^\d+\.\d+$/)
})

test('reads a list of several lines, and an empty one @SC-2168', () => {
  assert.deepEqual(freshLines("export const INSTALL_FRESH_LINES = ['0.2', '1.0'] as const"), ['0.2', '1.0'])
  assert.deepEqual(freshLines('export const INSTALL_FRESH_LINES = [] as const'), [])
})

test('refuses to guess when the list cannot be read @SC-2168', () => {
  assert.throws(() => freshLines('export const OTHER = 1'))
  assert.throws(() => freshLines('export const INSTALL_FRESH_LINES = [LINE] as const'))
})

test('a release before a line is on the other side of it, pre-releases included @SC-2168', () => {
  assert.equal(lineAfter('v0.1.0', ['0.2']), '0.2')
  assert.equal(lineAfter('v0.1.9', ['0.2']), '0.2')
  assert.equal(lineAfter('v0.1.0-alpha.6', ['0.2']), '0.2')
  assert.equal(lineAfter('0.1.0', ['0.2']), '0.2')
})

test('a release on or past every line is on the same side @SC-2168', () => {
  assert.equal(lineAfter('v0.2.0', ['0.2']), null)
  assert.equal(lineAfter('v0.2.0-rc.1', ['0.2']), null)
  assert.equal(lineAfter('v0.3.1', ['0.2']), null)
  assert.equal(lineAfter('v1.0.0', ['0.2']), null)
  assert.equal(lineAfter('v0.1.0', []), null)
})

test('names the first of several lines the release is before @SC-2168', () => {
  assert.equal(lineAfter('v0.1.0', ['0.2', '1.0']), '0.2')
  assert.equal(lineAfter('v0.2.4', ['0.2', '1.0']), '1.0')
})

test('a tag it cannot read is no side of anything @SC-2168', () => {
  assert.equal(lineAfter('latest', ['0.2']), null)
})

test('the skip line says which line and which release @SC-2168', () => {
  const line = skipLine('v0.1.0', '0.2')
  assert.match(line, /^Skipped: 0\.2 is installed fresh, not upgraded to/)
  assert.match(line, /v0\.1\.0 is before it/)
  assert.match(line, /reinstalled, not upgraded/)
})

test('run on this tree, it skips a release before the lines it lists and not one past them @SC-2168', () => {
  const lines = freshLines(readFileSync(join(root, 'host/src/upgrades/installFresh.ts'), 'utf8'))
  const first = lines[0]
  const [major, minor] = first.split('.').map(Number)
  const before = minor > 0 ? `v${major}.${minor - 1}.0` : `v${major - 1}.99.0`
  assert.match(execFileSync('node', [script, before], { encoding: 'utf8' }), /^Skipped: /)
  assert.equal(execFileSync('node', [script, `v${major}.${minor}.0`], { encoding: 'utf8' }), '')
})
