/**
 * The Computer's first start: it reads what it was told (its Site's address and a ticket worth one entrance), makes a
 * secret of its own that is told to nobody, enters with both, and clones the project's repositories for the user who
 * works here. The Site is site/src/computers/door.ts.
 */
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { furnish } from './furnish.mjs'

const WORKER = { uid: 1001, gid: 1001, home: '/home/work' }
const GIVE_UP_MS = 5 * 60_000

const TOLD = '/dev/disk/by-label/cidata'

async function told() {
  for (let n = 0; n < 20 && !fs.existsSync(TOLD); n++) await wait(500)
  if (!fs.existsSync(TOLD)) throw new Error('This Computer was not told which Site it is of.')
  fs.mkdirSync('/run/told', { recursive: true, mode: 0o700 })
  execFileSync('mount', ['-o', 'ro', TOLD, '/run/told'])
  try {
    return JSON.parse(fs.readFileSync('/run/told/user-data', 'utf8'))
  } finally {
    execFileSync('umount', ['/run/told'])
  }
}

async function enter({ site, computerId, ticket }, secret) {
  const secretHash = createHash('sha256').update(secret).digest('hex')
  // Not by the clock, which may be put right meanwhile: a machine starts with none.
  for (const until = performance.now() + GIVE_UP_MS; ;) {
    const res = await fetch(`${site}/enter`, {
      method: 'POST', body: JSON.stringify({ computerId, ticket, secretHash }), signal: AbortSignal.timeout(20_000),
    }).catch(err => ({ status: 0, why: String(err.cause ?? err) }))
    if (res.status === 200) return res.json()
    const why = res.why ?? `${res.status} ${await res.text()}`
    // Refused is final; the network, the Site or HQ may only be on their way.
    if ((res.status >= 400 && res.status < 500) || performance.now() > until) throw new Error(`The Site did not let this Computer in: ${why}`)
    await wait(2000)
  }
}

const asWorker = (command, args, cwd = WORKER.home) => execFileSync(command, args, {
  cwd, uid: WORKER.uid, gid: WORKER.gid, stdio: ['ignore', 'pipe', 'pipe'],
  env: { HOME: WORKER.home, USER: 'work', PATH: '/usr/local/bin:/usr/bin:/bin', GIT_TERMINAL_PROMPT: '0' },
}).toString()

/** A folder's name for a repository: its own where that is one, and never another's. */
function folderFor(name, taken) {
  const plain = name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'project'
  for (let n = 1; ; n++) {
    const folder = n === 1 ? plain : `${plain}-${n}`
    if (!taken.has(folder)) {
      taken.add(folder)
      return folder
    }
  }
}

process.once('uncaughtException', (err) => {
  console.log(`This Computer has not entered its Site: ${err.message}`)
  process.exit(1)
})

const given = await told()
const secret = randomBytes(32).toString('base64url')
const { project, repositories, environment } = await enter(given, secret)

const at = new URL(given.site)
const keep = (name, text) => {
  fs.writeFileSync(path.join(WORKER.home, name), text, { mode: 0o600 })
  fs.chownSync(path.join(WORKER.home, name), WORKER.uid, WORKER.gid)
}
keep('.git-credentials', `${at.protocol}//${given.computerId}:${secret}@${at.host}\n`)
// Beside Git's, which Git writes again in its own way.
keep('.agenthix.json', JSON.stringify({ site: at.origin, computerId: given.computerId, secret }))
asWorker('git', ['config', '--global', `credential.${at.origin}.helper`, 'store'])

if (environment) furnish(environment, WORKER)

const taken = new Set()
for (const { id, name } of repositories) {
  const folder = folderFor(name, taken)
  try {
    asWorker('git', ['clone', '-q', '-o', 'agenthix', `${at.origin}/git/${id}`, folder])
    console.log(`Cloned ${folder}`)
  } catch (err) {
    // A workspace without Git has nothing to clone, and the others are still wanted.
    fs.rmSync(path.join(WORKER.home, folder), { recursive: true, force: true })
    console.log(`Not cloned: ${folder}: ${String(err.stderr ?? err).trim()}`)
  }
}
fs.writeFileSync('/var/lib/agenthix/entered', '')
console.log(`This Computer works on ${JSON.stringify(project)}`)
