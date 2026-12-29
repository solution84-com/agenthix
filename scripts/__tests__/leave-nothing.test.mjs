// A test's virtual machines are deleted however the test ends, with a stand-in for limactl that keeps them as files.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const MACHINE = 'stand-in-one'
const LIMACTL = `#!/bin/sh
case "$1" in
  list) for f in "$LIMA_HOME"/stand-in-*; do [ -e "$f" ] && echo "$(basename "$f") Running"; done; exit 0 ;;
  delete) rm -f "$LIMA_HOME/$3" ;;
esac
`
const TEST = `import fs from 'node:fs'
import { deleteWhenThisEnds } from '${new URL('../cluster/leaveNothing.mjs', import.meta.url).href}'
const deleted = await deleteWhenThisEnds(['${MACHINE}'])
fs.writeFileSync(process.env.LIMA_HOME + '/${MACHINE}', '')
fs.writeFileSync(process.env.LIMA_HOME + '/other-machine', '')
console.log('made')
if (process.env.SAYS_DELETED) await deleted()
if (process.env.STAYS) setInterval(() => {}, 1000)
`

/** Runs the test until it has made its machine, ends it as `stop` says, and answers whether the machine went. */
async function endedBy(stop, env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'leave-nothing-'))
  const home = path.join(dir, 'machines')
  mkdirSync(home)
  writeFileSync(path.join(dir, 'limactl'), LIMACTL)
  chmodSync(path.join(dir, 'limactl'), 0o755)
  writeFileSync(path.join(dir, 'test.mjs'), TEST)
  try {
    const child = spawn(process.execPath, [path.join(dir, 'test.mjs')], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, LIMA_HOME: home, TEST_CLUSTER_NAME: 'stand-in', ...(stop ? { STAYS: '1' } : {}), ...env },
      stdio: ['ignore', 'pipe', 'ignore'], detached: true,
    })
    const ended = new Promise(r => child.on('exit', r))
    await new Promise(r => child.stdout.once('data', r))
    stop?.(child)
    const code = await ended
    if (!stop) assert.equal(code, 0)
    for (let i = 0; i < 100 && existsSync(path.join(home, MACHINE)); i++) await new Promise(r => setTimeout(r, 100))
    assert.ok(existsSync(path.join(home, 'other-machine')), 'a machine that is not the test’s was deleted')
    return !existsSync(path.join(home, MACHINE))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Every process that names the machine, the watcher included, as a job queue tells them all. */
const everyProcess = signal => child => {
  const ps = spawn('pkill', [`-${signal}`, '-f', `leaveNothing.mjs ${MACHINE}`])
  ps.on('exit', () => process.kill(-child.pid, signal))
}

test('one that ends by itself', async () => assert.ok(await endedBy(null)))
// Its machine is there again at once, as when the next test makes one of the same name.
test('one that deleted its own leaves the next test’s alone', async () => assert.equal(await endedBy(null, { SAYS_DELETED: '1' }), false))
test('one stopped with its group, as by Ctrl-C', async () => assert.ok(await endedBy(c => process.kill(-c.pid, 'SIGINT'))))
test('one killed', async () => assert.ok(await endedBy(c => c.kill('SIGKILL'))))
test('one stopped by a queue that tells every process', async () => assert.ok(await endedBy(everyProcess('SIGTERM'))))
