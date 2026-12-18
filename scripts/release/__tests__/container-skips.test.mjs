import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hostE2eBlocks, unexpectedSkips } from '../container-skips.mjs'

const source = [
  "describe('the host service image', () => {})",
  "describe.skipIf(!process.env.HOST_E2E)('HQ and its site, backed up', () => {})",
  "describe.skipIf(!process.env.HOST_E2E)(\"a site's backup, read\", () => {})",
  "describe.skipIf(!process.env.HOST_E2E)('the agent\\'s launcher', () => {})",
  "describe.skipIf(!available)('paths a container cannot change', () => {})",
].join('\n')

const t = (status, ...titles) => ({ status, ancestorTitles: titles, fullName: [...titles, 'a test'].join(' ') })
const report = (...files) => ({ testResults: files.map(([name, tests]) => ({ name: `/repo/${name}`, assertionResults: tests })) })
const check = r => unexpectedSkips(r, () => source, '/repo')

test("a HOST_E2E block's titles are read from the file, quoted either way and escaped", () => {
  assert.deepEqual(hostE2eBlocks(source), new Set(['HQ and its site, backed up', "a site's backup, read", "the agent's launcher"]))
})

test('a suite whose only skips are in HOST_E2E blocks passes', () => {
  const r = check(report(['host/a.container.test.ts', [t('passed', 'the host service image'), t('skipped', 'HQ and its site, backed up'), t('skipped', "the agent's launcher")]]))
  assert.deepEqual(r.problems, [])
  assert.deepEqual(r.counts, { passed: 1, failed: 0, skipped: 2, allowed: 2 })
})

test('any other skip fails, naming the file and the test, pending and todo included', () => {
  const r = check(report(['site/b.container.test.ts', [t('passed', 'x'), t('skipped', 'paths a container cannot change'), t('todo', 'y'), t('pending', 'z')]]))
  assert.equal(r.problems.length, 3)
  assert.match(r.problems[0], /^site\/b\.container\.test\.ts › paths a container cannot change a test \(skipped\)$/)
})

test("a skip in a file whose source can't be read is not allowed", () => {
  const r = unexpectedSkips(report(['host/c.container.test.ts', [t('passed', 'x'), t('skipped', 'HQ and its site, backed up')]]), () => '', '/repo')
  assert.equal(r.problems.length, 1)
})

test('a failed test is counted and left to vitest; a report where nothing ran fails', () => {
  assert.deepEqual(check(report(['a', [t('failed', 'x')]])).problems, [])
  assert.deepEqual(check(report()).problems, ['No test ran.'])
  assert.deepEqual(check(report(['host/a', [t('skipped', 'HQ and its site, backed up')]])).problems, ['No test ran.'])
})
