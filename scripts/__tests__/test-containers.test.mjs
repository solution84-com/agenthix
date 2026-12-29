// The clean-up beside a suite that starts containers (scripts/test-containers/), with a stand-in for Docker that keeps
// its containers, networks and volumes in a file: a run ended in any way leaves nothing of its own, and nothing of
// anyone else's is touched.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT } from '../regression/stack.mjs'

const until = async (ready, what) => {
  for (let i = 0; !ready(); i++) {
    if (i > 750) throw new Error(`waited 15 seconds for ${what}`)
    await new Promise((r) => setTimeout(r, 20))
  }
}

// One line per thing: kind, id, name, label. `rm` and `network rm` take ids; anything else asked is written down.
const STAND_IN = (dir) => `#!${process.execPath}
const fs = require('fs')
const file = ${JSON.stringify(join(dir, 'made'))}
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(join(dir, 'asked'))}, JSON.stringify(args) + '\\n')
const all = () => fs.readFileSync(file, 'utf8').split('\\n').filter(Boolean).map((l) => l.split(' '))
const after = (flag) => args[args.indexOf(flag) + 1]
const network = args[0] === 'network'
const verb = network || args[0] === 'container' ? args[1] : args[0]
if (verb === 'run' || verb === 'create') {
  const label = args.includes('--label') ? after('--label') : '-'
  fs.appendFileSync(file, [network ? 'network' : 'container', 'id' + process.pid, args.includes('--name') ? after('--name') : args.at(-1), label].join(' ') + '\\n')
} else if (verb === 'ps' || verb === 'ls') {
  const wanted = args.includes('--filter') ? after('--filter').slice('label='.length) : null
  for (const [kind, id, name, label] of all()) if (kind === (network ? 'network' : 'container') && (!wanted || label === wanted)) console.log(wanted ? id : id + '\\t' + name)
} else if (verb === 'rm') {
  fs.writeFileSync(file, all().filter(([, id]) => !args.includes(id)).map((l) => l.join(' ') + '\\n').join(''))
}
`

/** A suite's main process: it starts the clean-up, makes things as a suite does, says so, then waits or ends. */
const SUITE = (dir) => `import { spawnSync } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import setup from ${JSON.stringify(join(ROOT, 'scripts/test-containers/setup.mjs'))}
const teardown = setup()
const docker = (...args) => spawnSync('docker', args, { stdio: 'inherit' })
docker('run', '-d', '--name', 'fixed-name', 'image')
docker('container', 'create', '--name', 'made-here', 'image')
docker('network', 'create', 'own-net')
appendFileSync(process.env.TEST_CONTAINERS_PREFIXES, 'hteown1-\\n')
spawnSync(${JSON.stringify(join(dir, 'bin/docker'))}, ['run', '--name', 'hteown1-host', 'image']) // as a host service under test does
writeFileSync(${JSON.stringify(join(dir, 'ready'))}, process.env.PATH.split(':')[0])
writeFileSync(${JSON.stringify(join(dir, 'config'))}, process.env.DOCKER_CONFIG)
if (process.argv[2] === 'finish') await teardown()
else setTimeout(() => {}, 30_000)
`

async function withSuite(use) {
  const dir = mkdtempSync(join(tmpdir(), 'test-containers-test-'))
  const at = (name) => join(dir, name)
  try {
    mkdirSync(at('bin'))
    mkdirSync(at('tmp'))
    mkdirSync(at('home/.docker'), { recursive: true })
    writeFileSync(at('bin/docker'), STAND_IN(dir))
    chmodSync(at('bin/docker'), 0o755)
    const others = 'container other1 fixed-name-2 agenthix-test-run=another\ncontainer other2 hteown12-host -\ncontainer other3 agenthix-host -\nnetwork other4 agenthix-net -\n'
    writeFileSync(at('made'), others)
    writeFileSync(at('suite.mjs'), SUITE(dir))
    const start = (...args) => spawn(process.execPath, [at('suite.mjs'), ...args], {
      env: { ...process.env, PATH: `${at('bin')}:${process.env.PATH}`, HOME: at('home'), TMPDIR: at('tmp'), DOCKER_CONFIG: '' }, stdio: 'ignore', detached: true,
    })
    await use({ at, start, others, made: () => readFileSync(at('made'), 'utf8') })
  } finally {
    spawnSync('pkill', ['-f', `watch.mjs ${at('bin/docker')}`]) // it would go on looking for a while
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }) // what was just stopped may still write here
  }
}

for (const signal of ['SIGKILL', 'SIGTERM', 'SIGHUP', 'SIGINT']) {
  test(`a run ended by ${signal} leaves none of its containers and networks, and everyone else's as they were`, () => withSuite(async ({ at, start, others, made }) => {
    const suite = start()
    await until(() => existsSync(at('ready')), 'the suite')
    assert.equal(made().split('\n').length, others.split('\n').length + 4)
    process.kill(-suite.pid, signal) // the whole process group, as a terminal or a queue stops it
    await until(() => made() === others, 'the clean-up')
    const removed = readFileSync(at('asked'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((a) => !['run', 'container', 'ps'].includes(a[0]) && a[1] !== 'create' && a[1] !== 'ls')
    assert.ok(removed.every((a) => a[0] === 'rm' || (a[0] === 'network' && a[1] === 'rm')), JSON.stringify(removed))
    assert.ok(removed.every((a) => !a.includes('-v') && !a.includes('--volumes')), 'no volume is removed')
  }))
}

test('its docker asks no credential helper, which could wait for ever', () => withSuite(async ({ at, start }) => {
  writeFileSync(at('home/.docker/config.json'), JSON.stringify({ credsStore: 'desktop', currentContext: 'mine' }))
  const suite = start('finish')
  assert.equal(await new Promise((done) => suite.on('exit', done)), 0)
  assert.deepEqual(JSON.parse(readFileSync(join(readFileSync(at('config'), 'utf8'), 'config.json'), 'utf8')), { currentContext: 'mine' })
}))

test('a run that finishes waits for its clean-up', () => withSuite(async ({ at, start, others, made }) => {
  const suite = start('finish')
  assert.equal(await new Promise((done) => suite.on('exit', done)), 0)
  assert.equal(made(), others)
  assert.deepEqual(readdirSync(at('tmp')), [])
}))

test('what appears just after the run was killed is removed too, and its own docker starts nothing more', () => withSuite(async ({ at, start, others, made }) => {
  const suite = start()
  await until(() => existsSync(at('ready')), 'the suite')
  const own = join(readFileSync(at('ready'), 'utf8'), 'docker')
  process.kill(suite.pid, 'SIGKILL')
  await until(() => made() === others, 'the first look')
  const late = spawnSync(own, ['run', '--name', 'late', 'image'], { encoding: 'utf8' })
  assert.equal(late.status, 125)
  assert.match(late.stderr, /the test run that asked for this has ended/)
  await new Promise((r) => setTimeout(r, 2500)) // a few looks that find nothing
  appendFileSync(at('made'), 'container id0 hteown1-late -\n')
  await until(() => made() === others, 'the later look')
}))

test('other commands reach Docker as they were given', () => withSuite(async ({ at, start, others, made }) => {
  const suite = start()
  await until(() => existsSync(at('ready')), 'the suite')
  const own = join(readFileSync(at('ready'), 'utf8'), 'docker')
  for (const args of [['image', 'inspect', "it's one"], ['exec', 'c', 'sh', '-c', 'echo "a  b"'], ['compose', '-p', 'x', 'up', '-d'], ['version']]) {
    spawnSync(own, args)
    assert.deepEqual(JSON.parse(readFileSync(at('asked'), 'utf8').trim().split('\n').at(-1)), args)
  }
  process.kill(suite.pid, 'SIGKILL')
  await until(() => made() === others, 'the clean-up')
}))

const gone = (pid) => { try { process.kill(pid, 0); return false } catch { return true } }

test('a process that outlives a killed run still finds the docker that starts nothing, after the clean-up has ended', () => withSuite(async ({ at, start, others, made }) => {
  const orphan = `import { spawn } from 'node:child_process'
spawn(process.execPath, ['-e', ${JSON.stringify(`const fs = require('fs')
const wait = setInterval(() => {
  if (!fs.existsSync(${JSON.stringify(at('go'))})) return
  clearInterval(wait)
  const r = require('child_process').spawnSync('docker', ['run', '--name', 'late', 'image'])
  fs.writeFileSync(${JSON.stringify(at('tried'))}, String(r.status))
}, 20)
setTimeout(() => process.exit(), 30000)`)}], { detached: true, stdio: 'ignore' }).unref()
`
  writeFileSync(at('suite.mjs'), readFileSync(at('suite.mjs'), 'utf8').replace("docker('run',", `;(await import('node:fs')).writeFileSync(${JSON.stringify(at('orphan.mjs'))}, ${JSON.stringify(orphan)})
await import(${JSON.stringify(at('orphan.mjs'))})
docker('run',`))
  const suite = start()
  await until(() => existsSync(at('ready')), 'the suite')
  const watcher = Number(spawnSync('pgrep', ['-f', `watch.mjs ${at('bin/docker')}`], { encoding: 'utf8' }).stdout.trim())
  assert.ok(watcher)
  process.kill(suite.pid, 'SIGKILL')
  await until(() => gone(watcher), 'the clean-up to end')
  writeFileSync(at('go'), '')
  await until(() => existsSync(at('tried')) && readFileSync(at('tried'), 'utf8'), 'the orphan')
  assert.equal(readFileSync(at('tried'), 'utf8'), '125')
  assert.equal(made(), others)
}))

test("a killed run's folder is removed by a run a day later, and a newer one or a live run's is left", () => withSuite(async ({ at, start }) => {
  for (const [name, ended] of [['old', 25], ['new', 1], ['live', null]]) {
    mkdirSync(at(`tmp/test-containers-${name}`))
    if (ended === null) continue
    writeFileSync(at(`tmp/test-containers-${name}/ended`), '')
    const when = Date.now() / 1000 - ended * 3600
    utimesSync(at(`tmp/test-containers-${name}/ended`), when, when)
  }
  const suite = start('finish')
  assert.equal(await new Promise((done) => suite.on('exit', done)), 0)
  assert.deepEqual(readdirSync(at('tmp')).sort(), ['test-containers-live', 'test-containers-new'])
}))
