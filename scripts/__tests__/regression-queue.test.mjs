// The runner through a machine's own queue of heavy jobs, with a stand-in for the queue's command: no real queue is
// asked, and no suite runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { insideQueue, queueCommand, runThroughQueue } from '../regression/queue.mjs'
import { main } from '../regression/run.mjs'
import { ROOT } from '../regression/stack.mjs'
import { baseEnv } from '../regression/steps.mjs'

const RUNNER = join(ROOT, 'scripts/regression/run.mjs')
const quiet = { processes: () => [], cpuRead: () => [], testDatabase: null, read: () => 80, swap: () => null, load: () => 0, everyMs: 20, reminders: () => [] }
const until = async (ready) => {
  for (let i = 0; !ready(); i++) {
    if (i > 500) throw new Error('waited 10 seconds')
    await new Promise((r) => setTimeout(r, 20))
  }
}

async function inFolder(run) {
  const dir = mkdtempSync(join(tmpdir(), 'regression-queue-'))
  try {
    return await run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A queue's command that writes down what it was asked to run, and whether it was told a lock is held, then ends with `code`. */
function standIn(dir, code = 0) {
  const file = join(dir, 'queue.cjs')
  writeFileSync(file, `require('fs').appendFileSync(${JSON.stringify(join(dir, 'asked'))}, JSON.stringify({ args: process.argv.slice(2), held: process.env.HEAVY_LOCK_HELD }) + '\\n'); process.exit(${code})`)
  return `${process.execPath} ${file} run --`
}
const asked = (dir) => (existsSync(join(dir, 'asked')) ? readFileSync(join(dir, 'asked'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])

// A regression runs these tests as one of its steps, with the lock marked as held: the runner here starts outside one.
const outside = ({ HEAVY_LOCK_HELD: _, ...env }) => baseEnv(env)

function runner(args, env) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [RUNNER, ...args], { env: { ...outside(process.env), ...env } })
    let out = ''
    child.stdout.on('data', (c) => { out += c })
    child.stderr.on('data', (c) => { out += c })
    child.on('close', (code) => done({ code, out }))
  })
}

test('a queue is used only when one is set, once, and not to print something', () => {
  assert.equal(queueCommand({}, []), null)
  assert.equal(queueCommand({ REGRESSION_QUEUE: '  ' }, []), null)
  assert.deepEqual(queueCommand({ REGRESSION_QUEUE: ' my-queue  run -- ' }, ['--full']), ['my-queue', 'run', '--'])
  assert.equal(queueCommand({ REGRESSION_QUEUE: 'my-queue run --', REGRESSION_QUEUED: '1' }, []), null)
  for (const flag of ['--dry-run', '--help']) assert.equal(queueCommand({ REGRESSION_QUEUE: 'my-queue run --' }, ['--full', flag]), null)
})

test('the runner asks the queue for its turn with its own options, and ends as the queue says', () => inFolder(async (dir) => {
  writeFileSync(join(dir, 'summary.json'), '{"ok":true}') // an earlier run's record must not stand for one that never ran
  const { code } = await runner(['--full', '--mode', 'shared', '--logs', dir], { REGRESSION_QUEUE: standIn(dir, 7) })
  assert.equal(code, 7)
  assert.equal(existsSync(join(dir, 'summary.json')), false)
  assert.deepEqual(asked(dir), [{ args: ['run', '--', 'env', 'REGRESSION_QUEUED=1', process.execPath, RUNNER, '--full', '--mode', 'shared', '--logs', dir] }])
}))

test('a queue that starts its jobs in an environment of its own still starts the run once', () => inFolder(async (dir) => {
  const queue = join(dir, 'queue.cjs')
  writeFileSync(queue, `const fs = require('fs')
fs.appendFileSync(${JSON.stringify(join(dir, 'turns'))}, 'x')
if (fs.readFileSync(${JSON.stringify(join(dir, 'turns'))}, 'utf8').length > 2) process.exit(9)
const { REGRESSION_QUEUED, ...env } = process.env
process.exit(require('child_process').spawnSync(process.argv[2], process.argv.slice(3), { env, stdio: 'ignore' }).status)`)
  const printed = join(dir, 'inside.mjs') // stands for the runner inside: it says whether it would ask again
  writeFileSync(printed, `import { queueCommand } from ${JSON.stringify(join(ROOT, 'scripts/regression/queue.mjs'))}
process.exit(queueCommand(process.env, []) === null ? 0 : 5)`)
  const env = { ...baseEnv(process.env), REGRESSION_QUEUE: `${process.execPath} ${queue}` }
  assert.equal(await runThroughQueue([process.execPath, queue], [process.execPath, printed], { env }), 0)
  assert.equal(readFileSync(join(dir, 'turns'), 'utf8'), 'x')
}))

test('a wrong option is said at once, and the queue is not asked', () => inFolder(async (dir) => {
  const { code, out } = await runner(['--fulll'], { REGRESSION_QUEUE: standIn(dir) })
  assert.equal(code, 1)
  assert.match(out, /unknown option --fulll/)
  assert.deepEqual(asked(dir), [])
}))

test('too few slots are said at once, and the queue is not asked', () => inFolder(async (dir) => {
  mkdirSync(join(dir, 'logs'))
  writeFileSync(join(dir, 'logs/summary.json'), '{"ok":true}') // an earlier run's record
  const { code, out } = await runner(['--full', '--affected', 'HEAD', '--slots', '1', '--logs', join(dir, 'logs')], { REGRESSION_QUEUE: standIn(dir) })
  assert.equal(code, 1)
  assert.match(out, /1 slot\(s\) are too few for .*images \(\d+\).*Nothing was started/)
  assert.deepEqual(asked(dir), [])
  assert.equal(existsSync(join(dir, 'logs/summary.json')), false)
}))

test("a queue's command that is not there is said, with nothing run", async () => {
  const said = []
  assert.equal(await runThroughQueue(['/no/such/queue'], ['x'], { say: (m) => said.push(m) }), 127)
  assert.match(said[0], /did not start.*Nothing was run/)
})

test('a queue ended by a signal fails with 128 and its number', async () => {
  assert.equal(await runThroughQueue([process.execPath, '-e', "process.kill(process.pid, 'SIGKILL')"], [], { stdio: 'ignore' }), 137)
})

for (const [sent, got] of [['SIGTERM', 'SIGTERM'], ['SIGHUP', 'SIGHUP'], ['SIGINT', 'SIGTERM']]) {
  test(`${sent} to the runner reaches the queue as ${got}, and the runner waits for it to clean up`, () => inFolder(async (dir) => {
    const queue = join(dir, 'queue.cjs')
    const [ready, cleaned] = [join(dir, 'ready'), join(dir, 'cleaned')]
    writeFileSync(queue, `const fs = require('fs')
for (const s of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(s, () => setTimeout(() => { fs.writeFileSync(${JSON.stringify(cleaned)}, s); process.exit(143) }, 300))
setTimeout(() => process.exit(9), 20000)
fs.writeFileSync(${JSON.stringify(ready)}, '')`)
    const child = spawn(process.execPath, [RUNNER, '--full'], { env: { ...baseEnv(process.env), REGRESSION_QUEUE: `${process.execPath} ${queue}` }, stdio: 'ignore' })
    const ended = new Promise((done) => child.on('exit', (code) => done(code)))
    await until(() => existsSync(ready))
    child.kill(sent)
    assert.equal(await ended, 143)
    assert.equal(readFileSync(cleaned, 'utf8'), got)
  }))
}

for (const mode of ['close-out', 'shared']) {
  test(`in the queue, ${mode} mode touches no lock, ignores test runs that wait, and its steps may take the lock themselves`, () => inFolder(async (dir) => {
    const lock = join(dir, 'heavy.lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'pid'), String(process.ppid)) // held by a live process: a run that wanted it would wait
    const seen = join(dir, 'seen')
    const script = `require('fs').writeFileSync(${JSON.stringify(seen)}, JSON.stringify([process.env.HEAVY_LOCK_HELD, process.env.REGRESSION_QUEUE, process.env.REGRESSION_QUEUED].map((v) => v ?? null)))`
    const ok = await main(['--logs', join(dir, 'logs'), '--mode', mode], {
      ...quiet, queued: true, lockPath: lock, durationsPath: join(dir, 'd.json'),
      steps: [{ id: 'one', group: 'units', cwd: '.', cmd: ['node', '-e', script], kind: 'plain' }],
      processes: () => [{ pid: 999_999, ppid: 1, command: 'my-queue run -- npx vitest run' }], foreignWaitMs: 60, foreignEveryMs: 20,
    })
    assert.equal(ok, true)
    assert.deepEqual(JSON.parse(readFileSync(seen, 'utf8')), [lock, null, null])
    assert.deepEqual(readdirSync(lock), ['pid'])
  }))
}

test('no step inherits the queue, so a runner that a step starts is not taken for the one in the queue', () => {
  const env = baseEnv({ PATH: '/bin', REGRESSION_QUEUE: 'my-queue run --', REGRESSION_QUEUED: '1' })
  assert.deepEqual([env.REGRESSION_QUEUE, env.REGRESSION_QUEUED], [undefined, undefined])
  assert.equal(insideQueue(env), false)
})
