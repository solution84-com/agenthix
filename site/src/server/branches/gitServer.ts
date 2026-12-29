/**
 * Runs the server's side of a Computer's clone, fetch or push (program/serverOps.ts) in a commit helper of its own:
 * `body` is what Git sent, and what comes back is Git's answer as it is.
 */
import type { ChildProcess } from 'node:child_process'
import os from 'node:os'
import { PassThrough, type Readable } from 'node:stream'
import { containerRoots, helperAsk, helperDeps, helperName, type HelperDeps, type HelperSpec } from './helperContainer'
import { Slots, wroteWorkspace } from './helperSlots'
import { GIT_SERVER_PROGRAM } from './program/serverOps'

export type GitServerOp = 'fetchRefs' | 'fetch' | 'pushRefs' | 'push'
export type GitServerAsk = { op: GitServerOp; protocol?: string; /** Branches a push may not move. */ kept?: string[]; most?: number }
export type PushedBranch = { branch: string; commit: string; made: boolean }
export type GitServerAnswer = { ok: true; pushed?: PushedBranch[] } | { refused: string; detail?: string }
export type GitServed = { answer: GitServerAnswer; /** Fails when Git's own program did. */ body: Readable }

/** What one push may send. */
export const MOST_PUSHED = 1024 ** 3
const TIMEOUT_MS = 10 * 60_000
const LONGEST_ANSWER = 1024 * 1024

/** Its own few: a clone takes a while, and what screens read must not wait for one. */
const slots = new Slots(3)

export async function serveGit(workspace: { id: string; dir: string }, ask: GitServerAsk, body: Readable, deps: HelperDeps = helperDeps, limit: Slots = slots): Promise<GitServed> {
  const writes = ask.op === 'push'
  const spec: HelperSpec = { workspaceId: workspace.id, ws: { dir: workspace.dir, readOnly: !writes }, program: GIT_SERVER_PROGRAM, network: false, timeoutMs: TIMEOUT_MS }
  if (!(await deps.folderThere(workspace.dir))) return refused('not_repository')
  const release = await limit.acquire(TIMEOUT_MS / 10)
  if (!release) return refused('busy')
  if (writes) wroteWorkspace(workspace.id)
  const name = helperName(workspace.id, deps.nonce())
  const contained = deps.contained()
  let child: ChildProcess
  try {
    child = contained ? deps.open(helperAsk(spec, name)) : deps.spawnLocal({
      TOOL_GIT: 'git', TOOL_PATH: process.env.PATH ?? '/usr/bin:/bin', TOOL_TMP: os.tmpdir(), TOOL_DEADLINE: String(Date.now() + TIMEOUT_MS),
    }, GIT_SERVER_PROGRAM)
  } catch (err) {
    release()
    throw err
  }
  const stop = () => {
    child.kill('SIGKILL')
    if (contained) void deps.removeContainer(name)
  }
  const timer = setTimeout(stop, TIMEOUT_MS)
  child.once('close', () => {
    clearTimeout(timer)
    if (writes) wroteWorkspace(workspace.id)
    release()
  })
  const roots = contained ? containerRoots(spec) : { ws: workspace.dir }
  child.stdin!.on('error', () => {})
  child.stdin!.write(`${JSON.stringify({ ...ask, most: ask.most ?? MOST_PUSHED, roots })}\n`)
  // One who goes away part-way leaves an input that never ends.
  body.once('close', () => { if (!body.readableEnded) stop() })
  body.pipe(child.stdin!)
  return firstLine(child, stop)
}

const refused = (why: string, detail?: string): GitServed => ({ answer: { refused: why, ...(detail ? { detail } : {}) }, body: new PassThrough().end() })

/** The program's answer, and what follows it. */
function firstLine(child: ChildProcess, stop: () => void): Promise<GitServed> {
  return new Promise((resolve) => {
    const body = new PassThrough()
    let head = Buffer.alloc(0)
    let said = ''
    let answered = false
    const settle = (served: GitServed) => {
      answered = true
      resolve(served)
    }
    const read = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk])
      const at = head.indexOf(10)
      if (at < 0) {
        if (head.length > LONGEST_ANSWER) stop()
        return
      }
      const answer = JSON.parse(head.subarray(0, at).toString('utf8')) as GitServerAnswer
      if (head.length > at + 1) body.write(head.subarray(at + 1))
      child.stdout!.pipe(body, { end: false })
      settle({ answer, body })
    }
    child.stdout!.on('data', (chunk: Buffer) => {
      if (answered) return
      try { read(chunk) } catch { stop() }
    })
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { if (said.length < 4000) said += d })
    child.once('error', (err) => { if (!answered) settle(refused('helperFailed', err.message)) })
    child.once('close', (code) => {
      if (!answered) return settle(refused('helperFailed', said.slice(-1000)))
      if (code === 0) body.end()
      else body.destroy(new Error('Git ended early'))
    })
    body.once('close', () => { if (!body.readableEnded) stop() })
  })
}
