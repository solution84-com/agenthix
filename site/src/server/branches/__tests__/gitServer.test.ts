/** A real `git` against the Site's side of a Computer's clone, fetch and push, over HTTP as in a Computer. */
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { serveGit, type GitServerOp, type PushedBranch } from '../gitServer'
import { gitOn, local, makeOwner, op, sh, write, type Owner } from './gitFixture'

let owner: Owner
let server: http.Server
let url: string
let work: string
let pushed: PushedBranch[]
let kept: string[]
let most: number | undefined

const OPS: Record<string, GitServerOp> = { 'git-upload-pack': 'fetch', 'git-receive-pack': 'push' }

beforeEach(async () => {
  owner = makeOwner()
  await gitOn(owner)
  ;[pushed, kept, most] = [[], [], undefined]
  server = http.createServer((req, res) => {
    const at = new URL(req.url!, 'http://x')
    const service = at.searchParams.get('service') ?? at.pathname.split('/').pop()!
    const refs = at.pathname.endsWith('/info/refs')
    const op = refs ? OPS[service] === 'fetch' ? 'fetchRefs' : 'pushRefs' : OPS[service]!
    void serveGit({ id: 'w1', dir: owner.ws }, { op, protocol: req.headers['git-protocol'] as string, kept, most }, req, local).then(({ answer, body }) => {
      if ('refused' in answer) return res.writeHead(500).end(JSON.stringify(answer))
      pushed.push(...answer.pushed ?? [])
      res.writeHead(200, { 'content-type': `application/x-${service}-${refs ? 'advertisement' : 'result'}` })
      body.on('error', () => res.destroy()).pipe(res)
    })
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/git/w1`
  work = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'computer-')), 'project')
  await git(['clone', '-q', '-o', 'agenthix', url, work], os.tmpdir())
})
afterEach(async () => {
  await new Promise(r => server.close(r))
  fs.rmSync(owner.root, { recursive: true, force: true })
  fs.rmSync(path.dirname(work), { recursive: true, force: true })
})

/** What it said, whether it worked or not. */
function git(args: string[], cwd = work): Promise<{ ok: boolean; said: string }> {
  return new Promise(resolve => execFile('git', args, {
    cwd, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' },
  }, (err, out, said) => resolve({ ok: !err, said: `${out}${said}` })))
}
async function commit(name: string, body: string | Buffer = name): Promise<string> {
  fs.writeFileSync(path.join(work, name), body)
  await git(['add', '-A'])
  await git(['commit', '-qm', name])
  return (await git(['rev-parse', 'HEAD'])).said.trim()
}
const there = (branch: string) => { try { return sh(owner.ws, ['rev-parse', '--verify', '-q', `refs/heads/${branch}`]) } catch { return null } }
const refusal = (said: string) => /\[remote rejected\][^(]*\((.*)\)/.exec(said)?.[1]

it('clones main and fetches what came since, in either of Git\'s protocols @SC-2643', async () => {
  expect(fs.readFileSync(path.join(work, 'README.md'), 'utf8')).toBe('hello\n')
  expect((await git(['branch', '--show-current'])).said.trim()).toBe('main')
  sh(owner.ws, ['branch', 'my-task'])
  for (const version of ['0', '2']) {
    const main = sh(owner.ws, ['commit', '-q', '--allow-empty', '-m', `more ${version}`]) || sh(owner.ws, ['rev-parse', 'main'])
    expect((await git(['-c', `protocol.version=${version}`, 'fetch', '-q', 'agenthix'])).ok).toBe(true)
    expect((await git(['rev-parse', 'agenthix/main', 'agenthix/my-task'])).said.split('\n')[0]).toBe(main)
  }
})

it('makes a branch, and adds to one a push made @SC-2643', async () => {
  await git(['switch', '-qc', 'login/form'])
  const first = await commit('a')
  expect(await git(['push', 'agenthix', 'login/form'])).toMatchObject({ ok: true })
  expect(there('login/form')).toBe(first)
  const second = await commit('b', randomBytes(3 * 1024 * 1024))
  expect(await git(['push', 'agenthix', 'login/form'])).toMatchObject({ ok: true })
  expect(there('login/form')).toBe(second)
  expect(pushed).toEqual([{ branch: 'login/form', commit: first, made: true }, { branch: 'login/form', commit: second, made: false }])
  // At a commit that is there already, so nothing but the name is sent.
  await git(['branch', 'same'])
  expect(await git(['push', 'agenthix', 'same'])).toMatchObject({ ok: true })
  expect(there('same')).toBe(second)
  sh(owner.ws, ['fsck', '--strict'])
  expect(fs.readdirSync(path.join(owner.ws, '.git/objects')).filter(n => n.startsWith('tmp_'))).toEqual([])
})

it('refuses main, a tag, a deletion, another\'s branch and lost commits, and says why @SC-2643', async () => {
  const main = there('main')
  sh(owner.ws, ['branch', 'from-github'])
  await commit('a')
  expect(refusal((await git(['push', 'agenthix', 'main'])).said)).toContain('a person merges')
  await git(['tag', 'v1'])
  expect(refusal((await git(['push', 'agenthix', 'v1'])).said)).toContain('only branches')
  expect(refusal((await git(['push', 'agenthix', 'HEAD:from-github'])).said)).toContain('was not made by a push')
  expect(refusal((await git(['push', 'agenthix', 'HEAD:from-github/x'])).said)).toContain('name of another branch')
  await git(['push', 'agenthix', 'HEAD:mine'])
  expect(refusal((await git(['push', 'agenthix', ':mine'])).said)).toContain('deleted in Agenthix')
  await git(['commit', '-q', '--amend', '-m', 'other'])
  expect(refusal((await git(['push', '--force', 'agenthix', 'HEAD:mine'])).said)).toContain('earlier commits')
  kept = ['mine', 'task']
  await commit('b')
  expect(refusal((await git(['push', 'agenthix', 'HEAD:task'])).said)).toContain('a task or a conversation')
  expect(there('main')).toBe(main)
  expect(there('task')).toBeNull()
  expect(pushed).toHaveLength(1)
})

it('changes nothing when one of several is refused @SC-2643', async () => {
  await commit('a')
  const { ok, said } = await git(['push', 'agenthix', 'HEAD:new', 'HEAD:main'])
  expect([ok, there('new')]).toEqual([false, null])
  expect(said).toContain('another branch was refused')
})

it('says in the list of branches which ones a push left as they are @SC-2643', async () => {
  sh(owner.ws, ['branch', 'my-task'])
  await commit('a')
  await git(['push', 'agenthix', 'HEAD:computer/shop-1', 'HEAD:moved'])
  sh(owner.ws, ['update-ref', 'refs/heads/moved', there('main')!])
  const { branches } = await op(owner, { op: 'list', merged: [], max: 10 }) as unknown as { branches: { name: string; pushed?: true }[] }
  expect(branches.map(b => [b.name, b.pushed])).toEqual([['computer/shop-1', true], ['moved', undefined], ['my-task', undefined]])
})

it('takes no more pushes to a branch that something else moved @SC-2643', async () => {
  await commit('a')
  await git(['push', 'agenthix', 'HEAD:mine'])
  sh(owner.ws, ['update-ref', 'refs/heads/mine', there('main')!])
  await commit('b')
  expect(refusal((await git(['push', '--force', 'agenthix', 'HEAD:mine'])).said)).toContain('changed since')
})

it('takes in no commit that fails Git\'s checks, and none past the limit @SC-2643', async () => {
  const tree = sh(work, ['mktree'], `100644 blob ${sh(work, ['hash-object', '-w', '--stdin'], 'x')}\t.git\n`)
  const bad = sh(work, ['commit-tree', tree, '-m', 'bad'])
  expect(refusal((await git(['push', 'agenthix', `${bad}:refs/heads/bad`])).said)).toContain('did not pass the checks')
  most = 1024 * 1024
  await commit('large', randomBytes(2 * 1024 * 1024))
  expect((await git(['push', 'agenthix', 'HEAD:large'])).ok).toBe(false)
  expect([there('bad'), there('large')]).toEqual([null, null])
  expect(fs.readdirSync(path.join(owner.ws, '.git/objects')).filter(n => n.startsWith('tmp_'))).toEqual([])
})

it('runs nothing the repository\'s own settings name @SC-2643', async () => {
  const mark = path.join(owner.root, 'ran')
  write(owner.ws, '.git/hooks/pre-receive', `#!/bin/sh\ntouch ${mark}\n`)
  fs.chmodSync(path.join(owner.ws, '.git/hooks/pre-receive'), 0o755)
  sh(owner.ws, ['config', 'uploadpack.packObjectsHook', `touch ${mark};`])
  sh(owner.ws, ['config', 'core.fsmonitor', `touch ${mark};`])
  await commit('a')
  expect((await git(['push', 'agenthix', 'HEAD:mine'])).ok).toBe(true)
  expect((await git(['clone', '-q', url, `${work}-2`])).ok).toBe(true)
  expect(fs.existsSync(mark)).toBe(false)
})
