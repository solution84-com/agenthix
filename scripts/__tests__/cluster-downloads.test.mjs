// Where the test cluster's downloads go (scripts/cluster/downloads.mjs), and what happens when that place is not there.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const CLUSTER = fileURLToPath(new URL('../cluster/', import.meta.url))
const CONTENT = 'a system for a machine'
const SHA = createHash('sha256').update(CONTENT).digest('hex')
let server, url, folder
let asked = 0

const runs = (args, env) => new Promise(resolve =>
  execFile(process.execPath, args, { env: { ...process.env, ...env } }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, stdout: stdout.trim(), stderr })))
const downloads = (at, checksum = SHA) => runs([path.join(CLUSTER, 'downloads.mjs'), url, checksum], { TEST_CLUSTER_DOWNLOADS: at })

before(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-downloads-'))
  server = http.createServer((_, res) => { asked++; res.end(CONTENT) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${server.address().port}/system.img`
})
after(() => {
  server.close()
  fs.rmSync(folder, { recursive: true, force: true })
})

test('keeps a download in the chosen folder, and uses it again', async () => {
  const first = await downloads(folder)
  assert.equal(path.dirname(first.stdout), folder)
  assert.equal(fs.readFileSync(first.stdout, 'utf8'), CONTENT)
  assert.equal((await downloads(folder)).stdout, first.stdout)
  assert.equal(asked, 1)
})

test('keeps nothing that is not what was pinned', async () => {
  const other = fs.mkdtempSync(path.join(folder, 'other-'))
  const r = await downloads(other, '0'.repeat(64))
  assert.equal(r.code, 1)
  assert.match(r.stderr, /is not the content/)
  assert.deepEqual(fs.readdirSync(other), [])
})

test('stops when the chosen folder is not there, and does not make it', async () => {
  const gone = path.join(folder, 'not-connected', 'downloads')
  const before = asked
  const r = await downloads(gone)
  assert.equal(r.code, 1)
  assert.match(r.stderr, /TEST_CLUSTER_DOWNLOADS is .*there is no such folder/)
  assert.equal(asked, before)
  assert.equal(fs.existsSync(path.dirname(gone)), false)
  assert.match((await downloads('downloads')).stderr, /whole path/)
})

test("stops when the machines' own folder is not there, before Lima makes it", async () => {
  const gone = path.join(folder, 'machines')
  const r = await runs(['--input-type=module', '-e', `(await import(${JSON.stringify(pathToFileURL(path.join(CLUSTER, 'machines.mjs')).href)})).list()`], { LIMA_HOME: gone })
  assert.equal(r.code, 1)
  assert.match(r.stderr, /LIMA_HOME is .*there is no such folder/)
  assert.equal(fs.existsSync(gone), false)
})
