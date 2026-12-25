#!/usr/bin/env node
// The names of this checkout's test images, imgtest/<part>:<tag>. The worktrees of a clone share one Docker, so each has
// a tag of its own, its folder's name and a hash of its path; otherwise one's build would replace the images another's
// tests are running on. An ordinary clone has `dev`: a second clone on the same machine needs a TEST_IMAGE_TAG of its own.
//   node scripts/images/tag.mjs            the tag
//   node scripts/images/tag.mjs <part>     that part's image
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** The worktree's path, or null for an ordinary clone and for a copy without Git. */
function worktreePath(cwd) {
  try {
    const [dir, common, top] = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir', '--show-toplevel'],
      { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')
    return dir === common ? null : top
  } catch {
    return null
  }
}

export function imageTag({ cwd = ROOT, env = process.env } = {}) {
  if (env.TEST_IMAGE_TAG) return env.TEST_IMAGE_TAG
  const worktree = worktreePath(cwd)
  if (worktree === null) return 'dev'
  // What Docker takes as a tag: 128 letters, digits, `_`, `.` and `-`, starting with a letter, a digit or `_`.
  const name = path.basename(worktree).toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^[.-]+/, '').slice(0, 100)
  return `${name || 'worktree'}-${createHash('sha256').update(worktree).digest('hex').slice(0, 8)}`
}

export const testImage = (part, options) => `imgtest/${part}:${imageTag(options)}`

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [part] = process.argv.slice(2)
  console.log(part ? testImage(part) : imageTag())
}
