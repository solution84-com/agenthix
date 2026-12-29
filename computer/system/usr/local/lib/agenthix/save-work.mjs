/**
 * What is here and not at Agenthix yet, pushed there before the Computer goes: in every folder with a repository, what
 * is not committed, as work in progress on the branch it is on, and each branch with commits of its own. Nothing here is
 * changed, so it can be tried again. A branch Agenthix does not take is pushed beside it, under a name that says so.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const REMOTE = 'agenthix'
const PUSH_MS = 10 * 60_000

function git(cwd, args, env = {}) {
  // No hook runs: what they were made for is not this, and one that fails would keep the work here.
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', ...args], {
    cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'], timeout: PUSH_MS, maxBuffer: 64 * 1024 ** 2,
  }).toString().trim()
}
function maybe(cwd, args, env) {
  try { return git(cwd, args, env) } catch { return null }
}
const lines = text => (text ? text.split('\n') : [])

/** Every folder work is done in: each clone, and the further folders Git keeps for it. */
function folders(home) {
  const clones = fs.readdirSync(home, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(home, d.name, '.git', 'HEAD'))).map(d => path.join(home, d.name))
  return clones.filter(at => maybe(at, ['remote', 'get-url', REMOTE])).map(at => ({
    clone: at, trees: lines(maybe(at, ['worktree', 'list', '--porcelain'])).filter(l => l.startsWith('worktree ')).map(l => l.slice(9)).filter(t => fs.existsSync(t)),
  }))
}

/** What is not committed as a commit no branch here has; null when there is nothing. Asked twice, it is the same one. */
function uncommitted(tree, head) {
  if (!git(tree, ['status', '--porcelain'])) return null
  const index = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'save-')), 'index')
  try {
    const own = git(tree, ['rev-parse', '--path-format=absolute', '--git-path', 'index'])
    if (fs.existsSync(own)) fs.copyFileSync(own, index)
    git(tree, ['add', '-A'], { GIT_INDEX_FILE: index })
    const made = git(tree, ['write-tree'], { GIT_INDEX_FILE: index })
    const date = head ? git(tree, ['show', '-s', '--format=%cI', head]) : '2026-01-01T00:00:00Z'
    const who = { GIT_AUTHOR_NAME: 'Computer', GIT_AUTHOR_EMAIL: 'computer@agenthix.invalid', GIT_COMMITTER_NAME: 'Computer', GIT_COMMITTER_EMAIL: 'computer@agenthix.invalid', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }
    return git(tree, ['commit-tree', made, ...(head ? ['-p', head] : []), '-m', 'Work in progress, saved as the Computer was released'], who)
  } finally {
    fs.rmSync(path.dirname(index), { recursive: true, force: true })
  }
}

function push(clone, commit, branch, aside) {
  let why = ''
  for (const name of [...(branch ? [branch] : []), aside, ...[2, 3, 4, 5].map(n => `${aside}-${n}`)]) {
    try {
      git(clone, ['push', '-q', REMOTE, `${commit}:refs/heads/${name}`])
      return { branch: name }
    } catch (err) {
      const said = String(err.stderr ?? err).trim()
      why ||= said
      // Another name helps only where this one was refused.
      if (!/\[(remote )?rejected\]/.test(said)) break
    }
  }
  return { why }
}

/** `id`: the Computer's, for the names of what is pushed beside. */
export function saveWork(home, id) {
  const saved = []
  const problems = []
  for (const { clone, trees } of folders(home)) {
    const folder = path.basename(clone)
    try {
      const work = new Map()
      for (const l of lines(git(clone, ['for-each-ref', '--format=%(objectname) %(refname:short)', 'refs/heads']))) work.set(l.slice(41), l.slice(0, 40))
      const loose = []
      for (const tree of trees) {
        const head = maybe(tree, ['rev-parse', '--verify', '-q', 'HEAD'])
        const on = maybe(tree, ['symbolic-ref', '--short', '-q', 'HEAD'])
        const commit = uncommitted(tree, head) ?? head
        if (!commit) continue
        if (on) work.set(on, commit)
        else loose.push(commit)
      }
      for (const [branch, commit] of [...work, ...loose.map(c => [null, c])]) {
        if (!git(clone, ['rev-list', '-n', '1', commit, '--not', `--remotes=${REMOTE}`])) continue
        const done = push(clone, commit, branch, `saved-${id.slice(0, 8)}-${(branch ?? 'no-branch').replace(/[^A-Za-z0-9._-]+/g, '-')}`)
        if (done.branch) saved.push({ folder, branch: done.branch })
        else problems.push({ folder, why: done.why.slice(-500) })
      }
    } catch (err) {
      problems.push({ folder, why: String(err.stderr?.toString().trim() || err.message).slice(-500) })
    }
  }
  return { saved, problems }
}
