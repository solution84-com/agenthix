/**
 * A folder and a branch for each piece of work in this Computer, so that agents at work here at once each have their own
 * files. Every repository's clone is in the home folder; a piece of work has a further folder of each (`git worktree`),
 * which saving the Computer's work finds through its clone (save-work.mjs).
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const HOME = os.homedir()
const REMOTE = 'agenthix'
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/

const git = async (cwd, ...args) => (await run('git', args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 120_000, maxBuffer: 16 * 1024 ** 2 })).stdout.trim()
const has = (cwd, ref) => git(cwd, 'rev-parse', '--verify', '-q', `${ref}^{commit}`).then(() => true, () => false)

const made = new Map()

/** `work`: core's ComputerWork. Made the first time it is asked for; what is there already is left as it is. */
export function workFolder(work) {
  if (!NAME.test(work?.name ?? '')) throw new Error('The piece of work was not said.')
  let mine = made.get(work.name)
  if (!mine) made.set(work.name, mine = make(work).catch((err) => { made.delete(work.name); throw err }))
  return mine
}

async function make({ name, branch, from }) {
  const root = path.join(HOME, 'work', name)
  fs.mkdirSync(root, { recursive: true })
  const clones = fs.readdirSync(HOME, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(HOME, d.name, '.git', 'HEAD'))).map(d => d.name)
  const repositories = []
  for (const clone of clones) {
    const at = path.join(HOME, clone)
    const its = path.join(root, clone)
    if (!fs.existsSync(its)) {
      const id = path.basename(await git(at, 'remote', 'get-url', REMOTE).catch(() => ''))
      await git(at, 'fetch', '-q', REMOTE).catch(() => {})
      await git(at, 'worktree', 'prune')
      if (await has(at, `refs/heads/${branch}`)) await git(at, 'worktree', 'add', '-q', its, branch)
      else {
        // What an earlier Computer pushed of this work goes on; else where the work stands; else the main branch.
        const starts = [branch, from?.[id]].filter(Boolean).map(b => `refs/remotes/${REMOTE}/${b}`)
        let start = 'HEAD'
        for (const s of starts.reverse()) if (await has(at, s)) start = s
        if (start === 'HEAD' && await has(at, `refs/remotes/${REMOTE}/HEAD`)) start = `refs/remotes/${REMOTE}/HEAD`
        await git(at, 'worktree', 'add', '-q', '--no-track', '-b', branch, its, start)
      }
    }
    repositories.push(clone)
  }
  return { root, folder: repositories.length === 1 ? path.join(root, repositories[0]) : root, repositories }
}
