/**
 * What an agent does in this Computer, each as the Site asks for it (site/src/computers/errands.ts; what each is given is
 * core's workTools.ts). The agent itself is on the Site. A command is a process of its own that writes to a file, so it
 * goes on whatever becomes of the connection or of this program, and is asked about again by its id.
 */
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { workFolder } from './work-folder.mjs'

const HOME = os.homedir()
const KEPT = path.join(HOME, '.agenthix', 'commands')
/** Characters of one answer. Of a longer one the start and the end are given, where what matters mostly is. */
const START = 6_000
const END = 24_000
const LINES = 2000
const LONGEST_FILE = 10 * 1024 * 1024
const LONGEST_WAIT = 240
const ID = /^[A-Za-z0-9-]{1,64}$/

export class Refused extends Error {}
const refuse = (why) => { throw new Refused(why) }
const at = (p, folder) => (typeof p === 'string' && p ? path.resolve(folder, p.replace(/^~(?=\/|$)/, HOME)) : refuse('Say which file, by its path.'))
const cut = (text, where) => (text.length <= START + END ? text : `${text.slice(0, START)}\n\n[… ${text.length - START - END} characters left out${where} …]\n\n${text.slice(-END)}`)

const commands = new Map()
const paperOf = id => path.join(KEPT, `${id}.json`)
const alive = (pid) => { try { process.kill(-pid, 0); return true } catch { return false } }

/** Colours and progress bars drawn over themselves are noise to a reader of text. */
const PLAIN = { TERM: 'dumb', NO_COLOR: '1', DEBIAN_FRONTEND: 'noninteractive', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', PAGER: 'cat' }
/** What the project lets its Computers have (computer-enter.mjs). The system's own names stay the system's. */
const given = (() => { try { return JSON.parse(fs.readFileSync(path.join(HOME, '.agenthix', 'environment.json'), 'utf8')) } catch { return {} } })()
const signing = ({ name, email }) => ({ GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email })

function start(id, command, folder, work) {
  fs.mkdirSync(KEPT, { recursive: true })
  const file = path.join(KEPT, `${id}.log`)
  const out = fs.openSync(file, 'w')
  // A group of its own, so that stopping it stops all it started.
  const child = spawn('/bin/bash', ['-lc', command], { cwd: folder, detached: true, stdio: ['ignore', out, out], env: { ...given, ...process.env, ...PLAIN, ...(work.author ? signing(work.author) : {}) } })
  fs.closeSync(out)
  const kept = { id, file, work: work.name, pid: child.pid, began: Date.now(), from: 0, ended: null, exit: null }
  kept.over = new Promise((resolve) => {
    const end = (exit) => { Object.assign(kept, { ended: Date.now(), exit }); keep(kept); resolve() }
    child.once('error', (err) => { fs.appendFileSync(file, String(err)); end('not started') })
    child.once('exit', (code, signal) => end(code ?? signal))
  })
  commands.set(id, kept)
  keep(kept)
  return kept
}

function keep({ id, work, pid, began, ended, exit }) {
  try { fs.writeFileSync(paperOf(id), JSON.stringify({ work, pid, began, ended, exit })) } catch { /* It is known here all the same. */ }
}

/** One this program started before it was itself started again: how it ended is known only if it had by then. */
function found(id) {
  if (commands.has(id)) return commands.get(id)
  let paper
  try { paper = JSON.parse(fs.readFileSync(paperOf(ID.test(id) ? id : ''), 'utf8')) } catch { return null }
  const kept = { ...paper, id, file: path.join(KEPT, `${id}.log`), from: 0 }
  kept.over = kept.ended !== null ? Promise.resolve() : new Promise((resolve) => {
    const look = () => {
      if (alive(kept.pid)) return setTimeout(look, 1000)
      Object.assign(kept, { ended: Date.now(), exit: 'not known' })
      keep(kept)
      resolve()
    }
    look()
  })
  commands.set(id, kept)
  return kept
}

async function saying(kept, waitSeconds) {
  let timer
  await Promise.race([kept.over, new Promise((resolve) => { timer = setTimeout(resolve, waitSeconds * 1000) })])
  clearTimeout(timer)
  const seconds = Math.round(((kept.ended ?? Date.now()) - kept.began) / 1000)
  const said = { command: kept.id, running: kept.ended === null, exit: kept.exit, seconds }
  let text
  try {
    const fd = fs.openSync(kept.file, 'r')
    const { size } = fs.fstatSync(fd)
    const most = Math.min(Math.max(size - kept.from, 0), LONGEST_FILE)
    text = Buffer.alloc(most)
    fs.readSync(fd, text, 0, most, size - most)
    fs.closeSync(fd)
    kept.from = size
  } catch {
    return { ...said, output: `[What it said is not there any more: ${kept.file} was removed.]` }
  }
  return { ...said, output: cut(text.toString('utf8'), `; all of it is in ${kept.file}`) }
}

const wait = (given, otherwise) => Math.min(Math.max(Number.isFinite(given) ? given : otherwise, 0), LONGEST_WAIT)

const rg = (args, cwd) => new Promise((resolve) => {
  execFile('rg', args, { cwd, maxBuffer: 4 * 1024 * 1024, timeout: 60_000 }, (err, stdout, stderr) => {
    if (err && err.code !== 1 && !stdout) return resolve(`Not searched: ${stderr || err.message}`)
    resolve(cut(stdout || 'Nothing found.', '; ask for less'))
  })
})

const tools = {
  run({ command, folder, waitSeconds }, { id, work, here }) {
    if (typeof command !== 'string' || !command.trim()) refuse('There is no command.')
    const where = folder ? at(folder, here) : here
    if (!fs.existsSync(where)) refuse(`There is no folder ${where}.`)
    return saying(start(id, command, where, work), wait(waitSeconds, 120))
  },
  async command({ id, waitSeconds, stop }, { work }) {
    if (!id) return { text: [...commands.values()].filter(c => c.work === work.name).slice(-20).map(c => `${c.id}: ${c.ended === null ? 'running' : `ended, exit ${c.exit}`}`).join('\n') || 'You have started no command here.' }
    const kept = found(String(id)) ?? refuse(`There is no command ${id} here.`)
    if (stop && kept.ended === null) {
      const signal = (s) => { try { process.kill(-kept.pid, s) } catch { /* It has just ended. */ } }
      signal('SIGTERM')
      setTimeout(() => { if (kept.ended === null) signal('SIGKILL') }, 5000).unref()
    }
    return saying(kept, wait(waitSeconds, stop ? 7 : 60))
  },
  async read({ path: p, offset = 1, limit = LINES }, { here }) {
    const file = at(p, here)
    const its = fs.statSync(file, { throwIfNoEntry: false }) ?? refuse(`There is no file ${file}.`)
    if (its.isDirectory()) return { text: cut(fs.readdirSync(file, { withFileTypes: true }).map(e => e.name + (e.isDirectory() ? '/' : '')).join('\n'), '') }
    if (its.size > LONGEST_FILE) refuse(`${file} is too large to read whole; use a command.`)
    const bytes = fs.readFileSync(file)
    if (bytes.subarray(0, 8000).includes(0)) refuse(`${file} is not text.`)
    const lines = bytes.toString('utf8').split('\n')
    const first = Math.max(1, Math.floor(offset))
    const shown = lines.slice(first - 1, first - 1 + Math.min(Math.max(limit, 1), LINES))
    const more = lines.length - (first - 1 + shown.length)
    return { text: shown.map((l, n) => `${first + n}\t${l.slice(0, 2000)}`).join('\n').slice(0, 200_000) + (more > 0 ? `\n[${more} more lines; go on with offset ${first + shown.length}]` : '') }
  },
  async write({ path: p, content }, { here }) {
    const file = at(p, here)
    if (typeof content !== 'string') refuse('There is no content.')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const was = fs.existsSync(file)
    fs.writeFileSync(file, content)
    return { text: `${was ? 'Replaced' : 'Made'} ${file}.` }
  },
  async edit({ path: p, old, new: made, all }, { here }) {
    const file = at(p, here)
    if (!fs.existsSync(file)) refuse(`There is no file ${file}.`)
    if (typeof old !== 'string' || !old || typeof made !== 'string') refuse('Give the text to replace, and what replaces it.')
    const text = fs.readFileSync(file, 'utf8')
    const times = text.split(old).length - 1
    if (!times) refuse(`That text is not in ${file}. It must match exactly, spaces included.`)
    if (times > 1 && !all) refuse(`That text is in ${file} ${times} times. Give more of what is around it, or set all.`)
    fs.writeFileSync(file, text.split(old).join(made))
    return { text: `Changed ${file}${times > 1 ? `, in ${times} places` : ''}.` }
  },
  async search({ pattern, path: p, files, ignoreCase, around }, { here }) {
    if (typeof pattern !== 'string' || !pattern) refuse('Say what to look for.')
    return { text: await rg(['--line-number', '--no-heading', '--hidden', '-g', '!.git', '--max-columns', '500', ...(ignoreCase ? ['-i'] : []), ...(files ? ['-g', files] : []), ...(around ? ['-C', String(Math.min(around, 20))] : []), '-e', pattern, '--', p ? at(p, here) : '.'], here) }
  },
  async files({ pattern, path: p }, { here }) {
    return { text: await rg(['--files', '--hidden', '-g', '!.git', '-g', '!node_modules', ...(pattern ? ['-g', pattern] : []), '--', p ? at(p, here) : '.'], here) }
  },
}

export const isTool = ask => Object.hasOwn(tools, ask)

/** `work`: whose folder it is done in. */
export async function use(ask, { work, ...given }, id) {
  const { folder, repositories } = await workFolder(work)
  // Where the project was not cloned, an agent told nothing goes looking for it.
  const empty = repositories.length ? {} : { note: `No repository of the project is here: Git is not on for it, or it could not be cloned. Your folder is ${folder}.` }
  return { ...await tools[ask](given, { id, work, here: folder }), ...empty }
}
