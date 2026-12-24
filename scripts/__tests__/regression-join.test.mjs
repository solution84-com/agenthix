// node --test scripts/__tests__/regression-join.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joinRuns as join } from '../regression/join.mjs'

const step = (id, ok = true) => ({ id, group: 'units', ok, reruns: [], durationMs: 1000 })
const run = (logs, steps, more = {}) => ({ logs, summary: { full: true, stopped: null, tree: 't1', filesChanged: false, steps, ...more } })
const joinRuns = (runs, planned) => join(runs, planned, 't1')
const said = (r) => r.lines.join('\n')

test('several runs that made the whole plan, each step passing, are one pass', () => {
  assert.equal(joinRuns([run('a', [step('one')]), run('b', [step('two')])], ['one', 'two']).ok, true)
})

test('a failed step, a missing one, a stopped or unfinished run, or other files fail it, and are named', () => {
  const whole = [step('one'), step('two')]
  for (const [runs, words] of [
    [[run('a', [step('one'), step('two', false)])], /FAIL {2}two/],
    [[run('a', [step('one')])], /two did not run/],
    [[run('a', whole, { stopped: 'free memory under 10%' })], /a was stopped: free memory under 10%/],
    [[run('a', whole), { logs: 'b', summary: null }], /b has no finished run's record/],
    [[run('a', [step('one')]), run('b', [step('two')], { tree: 't2' })], /b is not on the files as they are now/],
    [[run('a', whole, { tree: undefined })], /a is not on the files as they are now/],
    [[run('a', whole, { filesChanged: true })], /files changed while a ran/],
    [[run('a', whole, { filesChanged: undefined })], /files changed while a ran/],
    [[run('a', whole), run('a', whole)], /a folder is named twice/],
    [[run('a', whole, { steps: undefined })], /a has no finished run's record/],
    [[run('a', [step('one'), { ...step('two'), counts: { passed: 0, failed: 0, skipped: 9 } }])], /two ran no test/],
    [[run('a', whole, { full: false })], /a is not from a full run/],
  ]) {
    const joined = joinRuns(runs, ['one', 'two'])
    assert.equal(joined.ok, false)
    assert.match(said(joined), words)
  }
})

test('a step run again counts as in the last run made, whatever order they are named in, and the earlier failure is said', () => {
  const again = joinRuns([run('a', [step('one', false)]), run('b', [step('one')])], ['one'])
  assert.equal(again.ok, true)
  assert.match(said(again), /failed in 1 earlier run/)
  assert.match(again.lines.at(-1), /1 passed only when run again/)
  const [early, late] = [run('a', [{ ...step('one'), startedAt: 1 }]), run('b', [{ ...step('one', false), startedAt: 2 }])]
  assert.equal(joinRuns([early, late], ['one']).ok, false)
  assert.equal(joinRuns([late, early], ['one']).ok, false)
})

test('images built again count only with the steps that test them run again', () => {
  const plan = ['images', 'site-container']
  const first = run('a', [step('images', false), step('site-container')])
  const alone = joinRuns([first, run('b', [step('images')])], plan)
  assert.equal(alone.ok, false)
  assert.match(said(alone), /site-container ran before the images were built again/)
  assert.equal(joinRuns([first, run('b', [step('images'), step('site-container')])], plan).ok, true)
  assert.equal(joinRuns([run('a', [step('images'), step('site-container', false)]), run('b', [step('site-container')])], plan).ok, true)
})
