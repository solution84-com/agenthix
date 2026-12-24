// A check that is stopped, then stopped again while it cleans up, still finishes: the terminal's Ctrl-C, or a queue's
// stop, and the regression runner's TERM reach a step one after the other. Docker and the browser tests' stack are
// stand-ins, so nothing is started.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT } from '../regression/stack.mjs'
import { baseEnv } from '../regression/steps.mjs'

const until = async (ready) => {
  for (let i = 0; !ready(); i++) {
    if (i > 500) throw new Error('waited 10 seconds')
    await new Promise((r) => setTimeout(r, 20))
  }
}

for (const again of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  test(`the migration check stopped, then stopped again by ${again}, still removes its database`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'stopped-twice-'))
    try {
      const at = (name) => join(dir, name)
      mkdirSync(at('bin'))
      // `exec` answers "not ready", so the check waits for its database; `rm` takes a while, as the real one does.
      writeFileSync(at('bin/docker'), `#!/bin/sh
case "$1" in
  inspect) exit 1 ;;
  exec) : > '${at('waiting')}'; exit 1 ;;
  rm) : > '${at('removing')}'; sleep 0.5; echo "$*" > '${at('removed')}' ;;
esac
`)
      chmodSync(at('bin/docker'), 0o755)
      const child = spawn('bash', [join(ROOT, 'scripts/migration-check/run.sh')], {
        env: { ...baseEnv(process.env), PATH: `${at('bin')}:${process.env.PATH}`, TMPDIR: dir, MIGRATION_CHECK_FROM: 'HEAD', MIGRATION_CHECK_NAMESPACE: 'mcktwice', MIGRATION_CHECK_KEEP: '0' },
        stdio: 'ignore',
      })
      const ended = new Promise((done) => child.on('exit', (code, signal) => done({ code, signal })))
      await until(() => existsSync(at('waiting')))
      child.kill('SIGTERM')
      await until(() => existsSync(at('removing')))
      child.kill(again)
      const { code, signal } = await ended
      assert.ok(code !== 0 || signal, 'a stopped check does not pass')
      assert.equal(existsSync(at('removed')) && readFileSync(at('removed'), 'utf8').trim(), 'rm -f -v mcktwice-db')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

for (const first of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  test(`a browser-test run stopped by ${first}, then told again, finishes stopping its stack, once`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'stopped-twice-'))
    try {
      const at = (name) => join(dir, name)
      writeFileSync(at('step.mjs'), `import { appendFileSync, writeFileSync } from 'node:fs'
import { cleanUpWhenStopped } from ${JSON.stringify(join(ROOT, 'scripts/regression/stack.mjs'))}
cleanUpWhenStopped(async () => {
  writeFileSync(${JSON.stringify(at('stopping'))}, '')
  await new Promise((r) => setTimeout(r, 500))
  appendFileSync(${JSON.stringify(at('stopped'))}, 'x')
})
setTimeout(() => process.exit(9), 20000)
writeFileSync(${JSON.stringify(at('ready'))}, '')`)
      const child = spawn(process.execPath, [at('step.mjs')], { env: baseEnv(process.env), stdio: 'ignore' })
      const ended = new Promise((done) => child.on('exit', (code) => done(code)))
      await until(() => existsSync(at('ready')))
      child.kill(first)
      await until(() => existsSync(at('stopping')))
      child.kill('SIGTERM')
      child.kill(first)
      assert.equal(await ended, 1)
      assert.equal(existsSync(at('stopped')) && readFileSync(at('stopped'), 'utf8'), 'x')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
}
