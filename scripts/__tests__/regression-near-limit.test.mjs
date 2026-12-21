import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nearLimit } from '../regression/near-limit.mjs'

const spec = (title, line, tests) => ({ title, file: 'a.spec.ts', line, tests })
const run = (projectName, timeout, ...durations) =>
  ({ projectName, timeout, status: 'expected', results: durations.map((duration) => ({ duration })) })

test('lists the tests within the margin of their limit, by their slowest try, nearest the limit first', () => {
  const report = { suites: [{ specs: [
    spec('fast', 3, [run('chromium', 30_000, 4_000)]),
    spec('close', 9, [run('chromium', 30_000, 26_000)]),
  ], suites: [{ specs: [
    spec('retried', 20, [run('not-secure', 30_000, 10_000, 29_000)]),
    spec('long limit', 30, [run('chromium', 600_000, 30_000)]),
    spec('no limit', 40, [run('chromium', 0, 90_000)]),
  ] }] }] }
  assert.deepEqual(nearLimit([report]).map((t) => [t.name, t.project, t.ms]), [
    ['retried', 'not-secure', 29_000],
    ['close', 'chromium', 26_000],
  ])
})

test('a test in several reports is listed once, by its slowest run, and the margin can be widened', () => {
  const one = { suites: [{ specs: [spec('close', 9, [run('chromium', 30_000, 22_000)])] }] }
  const two = { suites: [{ specs: [spec('close', 9, [run('chromium', 30_000, 24_000)])] }] }
  assert.deepEqual(nearLimit([one, two]), [])
  assert.deepEqual(nearLimit([one, two], { marginMs: 8_000 }).map((t) => t.ms), [24_000])
})
