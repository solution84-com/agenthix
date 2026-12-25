// A closed terminal (SIGHUP) ends what hq's compiled run and the cross-app tests started, as Ctrl-C does. The server,
// the web page's server and the apps are stand-ins.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT } from '../regression/stack.mjs'

const until = async (ready) => {
  for (let i = 0; !ready(); i++) {
    if (i > 500) throw new Error('waited 10 seconds')
    await new Promise((r) => setTimeout(r, 20))
  }
}
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

/** Runs `script` until it has written `ready` (a process id it started), closes its terminal, and gives its exit. */
async function hangUp(script, use) {
  const dir = mkdtempSync(join(tmpdir(), 'closed-terminal-'))
  try {
    const at = (name) => join(dir, name)
    writeFileSync(at('step.mjs'), script(at))
    const child = spawn(process.execPath, [at('step.mjs')], { stdio: 'ignore' })
    const ended = new Promise((done) => child.on('exit', (code, signal) => done(code ?? signal)))
    await until(() => existsSync(at('ready')) && readFileSync(at('ready'), 'utf8'))
    const started = Number(readFileSync(at('ready'), 'utf8'))
    assert.ok(alive(started))
    child.kill('SIGHUP')
    const code = await ended
    await until(() => !alive(started))
    use({ at, code })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const IDLE = `spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { detached: true, stdio: 'ignore' })`

test("a closed terminal ends hq's server and web page, and removes the web page's folder", () => hangUp((at) => {
  mkdirSync(at('cache'))
  return `import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { stopTogether } from ${JSON.stringify(join(ROOT, 'scripts/regression/hq-built.mjs'))}
const server = ${IDLE}
stopTogether(server, { cacheDir: ${JSON.stringify(at('cache'))}, server: { close: async () => writeFileSync(${JSON.stringify(at('closed'))}, '') } })
setTimeout(() => process.exit(9), 20000)
writeFileSync(${JSON.stringify(at('ready'))}, String(server.pid))`
}, ({ at, code }) => {
  assert.equal(code, 0)
  assert.equal(existsSync(at('cache')), false)
  assert.equal(existsSync(at('closed')), true)
}))

test('a closed terminal ends the apps the cross-app tests started', () => hangUp((at) => `import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { endAppsWithThisProcess } from ${JSON.stringify(join(ROOT, 'tests/cross-app/harness/processOwner.ts'))}
const app = ${IDLE}
endAppsWithThisProcess(() => [null, undefined, app.pid])
setTimeout(() => process.exit(9), 20000)
writeFileSync(${JSON.stringify(at('ready'))}, String(app.pid))`, ({ code }) => assert.equal(code, 129)))
