/**
 * The commit helper's program for a Computer's Git (cluster spec, Computers section 3): the server's side of a clone, a
 * fetch and a push, in Git's own protocol over HTTP. Run by itself, not among `program.ts`'s operations: its first line
 * of input is the request, and all that follows is what Git sent; its first line of output is the answer, and all that
 * follows goes to Git as it is.
 *
 * A push is taken apart here rather than by Git's `receive-pack`, so nothing of it is in the repository before every
 * rule holds: its commits arrive in a folder of their own, are checked, and join the others only then. A push that
 * breaks one rule changes nothing. It may:
 *
 * - make a branch;
 * - add commits to a branch that a push made and that nothing else has moved since. Which those are is kept beside the
 *   repository (`agenthix-pushed.json`: name → where the last push left it), so it goes wherever the repository goes.
 *
 * `main`, the branches named in `kept` (hq's: a task's or a conversation's), tags, deletions and rewritten history are
 * refused.
 */
import { PROGRAM_COPY_OPS } from './copyOps'
import { PROGRAM_CORE } from './core'

const SERVER = String.raw`
const NONE = '0'.repeat(40)
const MAX_COMMANDS = 50
const MAX_ASKED = 16 * 1024 * 1024

const pkt = (s) => (Buffer.byteLength(s) + 4).toString(16).padStart(4, '0') + s

/** The input, a part at a time. */
class Input {
  constructor() { this.it = process.stdin[Symbol.asyncIterator](); this.left = Buffer.alloc(0) }
  async more() {
    const { value, done } = await this.it.next()
    if (done) return false
    this.left = Buffer.concat([this.left, value])
    return true
  }
  async line() {
    let at
    while ((at = this.left.indexOf(10)) < 0) if (!(await this.more())) throw new Refusal('invalid')
    const l = this.left.subarray(0, at).toString('utf8')
    this.left = this.left.subarray(at + 1)
    return l
  }
  async take(n) {
    while (this.left.length < n) if (!(await this.more())) throw new Refusal('invalid')
    const b = this.left.subarray(0, n)
    this.left = this.left.subarray(n)
    return b
  }
  /** One of Git's lines, which say their own length first; null for the mark that ends a list. */
  async pkt() {
    const size = String(await this.take(4))
    if (!/^[0-9a-f]{4}$/.test(size)) throw new Refusal('invalid')
    const n = parseInt(size, 16)
    if (n === 0) return null
    if (n < 4) throw new Refusal('invalid')
    return this.take(n - 4)
  }
  async all() {
    while (await this.more()) if (this.left.length > MAX_ASKED) throw new Refusal('invalid')
    return this.left
  }
  async *rest() {
    if (this.left.length) yield this.left
    this.left = Buffer.alloc(0)
    for (;;) {
      const { value, done } = await this.it.next()
      if (done) return
      yield value
    }
  }
}

const write = (bytes) => new Promise((resolve, reject) => process.stdout.write(bytes, (e) => (e ? reject(e) : resolve())))
let answered = false
const answer = (a) => { answered = true; return write(JSON.stringify(a) + '\n') }

/** Runs one git with its input given and its output let through, or kept when \`keep\`. */
function gitThrough(at, args, input, keep, extra) {
  return new Promise((resolve, reject) => {
    const left = DEADLINE - Date.now()
    if (left <= 0) return reject(new Refusal('timedOut'))
    const child = cp.spawn(GIT, SAFE.concat(args), { cwd: at.dir, env: gitEnv(at, extra), stdio: ['pipe', keep ? 'pipe' : 'inherit', 'pipe'], timeout: left, killSignal: 'SIGKILL' })
    let out = '', err = ''
    if (keep) child.stdout.setEncoding('utf8').on('data', (d) => { out += d })
    child.stderr.setEncoding('utf8').on('data', (d) => { if (err.length < 4000) err += d })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Refusal('gitFailed', err.slice(-2000)))))
    child.stdin.on('error', () => {})
    require('node:stream').Readable.from(input).on('error', () => child.kill('SIGKILL')).pipe(child.stdin)
  })
}

/** A Git folder of our own that shows the repository's branches, with \`main\` as the one checked out. */
function shown(R, gd) {
  const at = { dir: cleanGitDir(), objects: path.join(R.ws, '.git', 'objects') }
  const main = mainOf(gd)
  mirrorRefs(at.dir, allBranches(gd))
  fs.writeFileSync(path.join(at.dir, 'HEAD'), 'ref: refs/heads/' + main + '\n')
  return at
}

const protocolOf = (q) => (q.protocol === 'version=2' ? { GIT_PROTOCOL: 'version=2' } : {})

function keepPushed(gd, pushed) {
  const abs = path.join(gd, PUSHED)
  fs.rmSync(abs + '.new', { force: true })
  fs.writeFileSync(abs + '.new', JSON.stringify(Object.fromEntries(pushed)), { flag: 'wx' })
  fs.renameSync(abs + '.new', abs)
}

const WHY = {
  main: 'main changes only when a person merges into it. Push to another branch',
  kept: 'this branch belongs to a task or a conversation. Push to another branch',
  notPushed: 'this branch was not made by a push, or was changed since. Push to another branch',
  deletes: 'branches are deleted in Agenthix, not by a push',
  kind: 'only branches can be pushed',
  name: 'a branch cannot have this name',
  clash: 'its name begins with, or is the beginning of, the name of another branch',
  moved: 'it has changed since. Fetch first',
  rewrites: 'its earlier commits would be lost. Push to another branch',
  notCommit: 'it does not point at a commit',
}

function commandOf(line) {
  const m = /^([0-9a-f]{40}) ([0-9a-f]{40}) ([^\0\n]+)\n?$/.exec(line.toString('utf8').split('\0')[0])
  if (!m) throw new Refusal('invalid')
  return { from: m[1] === NONE ? null : m[1], to: m[2] === NONE ? null : m[2], ref: m[3] }
}

function ruleBroken(c, all, s) {
  if (!c.ref.startsWith('refs/heads/')) return 'kind'
  const name = c.ref.slice('refs/heads/'.length)
  if (!isBranch(name)) return 'name'
  if (name === s.main) return 'main'
  if (!c.to) return 'deletes'
  if (s.kept.has(name)) return 'kept'
  const now = s.branches.get(name) || null
  if (now && s.pushed.get(name) !== now) return 'notPushed'
  if (now !== c.from) return 'moved'
  const others = [...s.branches.keys(), ...all.filter((o) => o !== c).map((o) => o.ref.slice('refs/heads/'.length))]
  if (!now && others.some((o) => o === name || o.startsWith(name + '/') || name.startsWith(o + '/'))) return 'clash'
  return null
}

const serve = {
  async fetchRefs(q, R) {
    const at = shown(R, gitDirOf(R.ws))
    await answer({ ok: true })
    await write(pkt('# service=git-upload-pack\n') + '0000')
    await gitThrough(at, ['upload-pack', '--stateless-rpc', '--advertise-refs', at.dir], [], false, protocolOf(q))
  },

  async fetch(q, R, input) {
    const at = shown(R, gitDirOf(R.ws))
    const asked = await input.all()
    await answer({ ok: true })
    await gitThrough(at, ['upload-pack', '--stateless-rpc', at.dir], [asked], false, protocolOf(q))
  },

  async pushRefs(q, R) {
    const branches = [...allBranches(gitDirOf(R.ws))].sort((a, b) => (a[0] < b[0] ? -1 : 1))
    // "delete-refs" is offered only so that a deletion is refused in words of ours.
    const can = '\0report-status delete-refs ofs-delta object-format=sha1 agent=agenthix'
    const listed = branches.map(([name, id], i) => pkt(id + ' refs/heads/' + name + (i ? '' : can) + '\n'))
    await answer({ ok: true })
    await write(pkt('# service=git-receive-pack\n') + '0000' + (listed.length ? listed.join('') : pkt(NONE + ' capabilities^{}' + can + '\n')) + '0000')
  },

  async push(q, R, input) {
    const gd = gitDirOf(R.ws)
    const commands = []
    for (let l = await input.pkt(); l; l = await input.pkt()) {
      if (commands.length === MAX_COMMANDS) throw new Refusal('invalid')
      commands.push(commandOf(l))
    }
    const kept = new Set(Array.isArray(q.kept) ? q.kept : [])
    const state = { main: mainOf(gd), branches: allBranches(gd), pushed: pushedOf(gd), kept }
    let why = commands.map((c) => ruleBroken(c, commands, state))
    const incoming = fs.mkdtempSync(path.join(gd, 'objects', 'tmp_objdir-incoming-'))
    const done = []
    let unpack = 'ok'
    try {
      if (commands.length && !why.some(Boolean)) {
        fs.mkdirSync(path.join(incoming, 'pack'))
        const at = { dir: cleanGitDir(), objects: incoming }
        try {
          await gitThrough(at, ['index-pack', '--stdin', '--strict', '--fix-thin', '--max-input-size=' + q.most], input.rest(), true)
        } catch (e) {
          if (!(e instanceof Refusal) || e.code !== 'gitFailed') throw e
          unpack = /exceeds maximum allowed size/.test(e.detail) ? 'it is larger than ' + Math.round(q.most / 1048576) + ' MB' : 'its commits did not pass the checks'
          process.stderr.write(e.detail)
        }
        if (unpack === 'ok') {
          why = commands.map((c) => {
            if (text(git(at, ['cat-file', '-t', c.to], { allowFail: true })) !== 'commit') return 'notCommit'
            return c.from && !isAncestor(at, c.from, c.to) ? 'rewrites' : null
          })
          const tips = [...state.branches.values()].map((id) => '^' + id)
          const whole = why.some(Boolean) || git(at, ['rev-list', '--objects', '--quiet', '--stdin'], { input: commands.map((c) => c.to).concat(tips).join('\n') + '\n', allowFail: true }).status === 0
          if (!whole) unpack = 'some of its commits or files are missing'
        }
        if (unpack === 'ok' && !why.some(Boolean)) {
          const packs = path.join(gd, 'objects', 'pack')
          fs.mkdirSync(packs, { recursive: true })
          // Git looks for a pack by its index, so that comes last.
          for (const f of fs.readdirSync(path.join(incoming, 'pack')).sort((a, b) => a.endsWith('.idx') - b.endsWith('.idx'))) {
            fs.renameSync(path.join(incoming, 'pack', f), path.join(packs, f))
          }
          for (const c of commands) {
            const name = c.ref.slice('refs/heads/'.length)
            writeBranch(gd, name, c.to, c.from)
            state.pushed.set(name, c.to)
            keepPushed(gd, state.pushed)
            done.push({ branch: name, commit: c.to, made: !c.from })
          }
        }
      }
    } finally {
      fs.rmSync(incoming, { recursive: true, force: true })
    }
    // What was sent and not read would leave Git waiting to send it.
    for await (const _ of input.rest()) { /* let go */ }
    const broken = unpack !== 'ok' || why.some(Boolean)
    const said = commands.map((c, i) => pkt(broken
      ? 'ng ' + c.ref + ' ' + (why[i] ? WHY[why[i]] : unpack !== 'ok' ? unpack : 'nothing was pushed, because another branch was refused') + '\n'
      : 'ok ' + c.ref + '\n'))
    await answer({ ok: true, pushed: done })
    await write(pkt('unpack ' + (unpack === 'ok' ? 'ok' : 'error') + '\n') + said.join('') + '0000')
  },
}

async function main() {
  const input = new Input()
  try {
    const q = JSON.parse(await input.line())
    const run = Object.prototype.hasOwnProperty.call(serve, q.op) ? serve[q.op] : null
    if (!run) throw new Refusal('unknownOp')
    await run(q, useRoots(q.roots || {}), input)
  } catch (e) {
    process.exitCode = 1
    // What follows an answer is Git's own: a failure there is told by how this ends.
    if (answered) return
    await answer(e instanceof Refusal ? { refused: e.code, detail: e.detail } : { refused: 'failed', detail: String(e && e.message || e).slice(0, 500) }).catch(() => {})
  }
}
void main()
`

export const GIT_SERVER_PROGRAM = [PROGRAM_CORE, 'const ops = {}', PROGRAM_COPY_OPS, SERVER].join('\n')
