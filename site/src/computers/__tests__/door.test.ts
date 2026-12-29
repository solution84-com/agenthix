/** A Computer's Git against the Site's door, its project's files here and on another machine of the Site. */
import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComputerAsk } from '@agenthix/core'

const { away, dirs } = vi.hoisted(() => ({ away: { machine: null as string | null, links: null as unknown }, dirs: { root: '', ws: '' } }))
vi.mock('#db', () => ({ prisma: {} }))
vi.mock('../../agents/agentDiskPaths', async original => ({ ...await original<object>(), getSiteRoot: () => dirs.root }))
vi.mock('../../server/storage/paths', async original => ({ ...await original<object>(), getCodeDir: () => dirs.ws }))
vi.mock('../../server/homes/homes', async original => ({ ...await original<object>(), awayHomeOf: () => away.machine }))
vi.mock('../../server/homes/homeLinks', async original => ({ ...await original<object>(), homeLinks: () => away.links }))

import { StreamMux } from '@agenthix/core'
import { ContentStream } from '../../server/hq/content/contentStream'
import { gitOn, makeOwner, sh, type Owner } from '../../server/branches/__tests__/gitFixture'
import { Carries } from '../carries'
import { ComputersDoor, type DoorDeps } from '../door'
import { Errands, type Errand } from '../errands'
import { computerGit, serveGitToSite } from '../git'
import { NotAllowed } from '../hqAsk'

const SECRET = 'made-by-itself'
let owner: Owner
let door: ComputersDoor
let url: string
let work: string
let asked: ComputerAsk[]
let entered: string[]
let refuses: NotAllowed | null
let errands: Errands

const ENVIRONMENT = { name: 'Development', variables: { REGION: 'eu' }, secrets: [{ name: 'KEY', base64: 'a2V5', file: false }] }

beforeEach(async () => {
  owner = makeOwner()
  await gitOn(owner)
  Object.assign(dirs, { root: owner.root, ws: owner.ws })
  Object.assign(away, { machine: null, links: null })
  ;[asked, entered, refuses, errands] = [[], [], null, new Errands(300)]
  const deps: DoorDeps = {
    ask: (ask) => {
      asked.push(ask)
      if (refuses) return Promise.reject(refuses)
      return Promise.resolve(ask.ask === 'enter' ? { projectId: 'p1', projectName: 'Storefront', environment: ENVIRONMENT } : { projectId: 'p1', kept: ['task'] })
    },
    entered: (id, hash) => { entered.push(`${id} ${hash}`); return Promise.resolve() },
    repositories: () => Promise.resolve([{ id: 'w1', name: 'shop' }]),
    git: computerGit,
    errands,
    carries: new Carries(errands),
  }
  door = new ComputersDoor(deps)
  url = `http://127.0.0.1:${await door.listen(0, '127.0.0.1')}`
  work = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'computer-')), 'shop')
})
afterEach(() => {
  door.stop()
  fs.rmSync(owner.root, { recursive: true, force: true })
  fs.rmSync(path.dirname(work), { recursive: true, force: true })
})

function git(args: string[], cwd = work): Promise<{ ok: boolean; said: string }> {
  return new Promise(resolve => execFile('git', args, {
    cwd, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' },
  }, (err, out, said) => resolve({ ok: !err, said: `${out}${said}` })))
}
const remote = (id = 'w1') => `${url.replace('//', `//c1:${SECRET}@`)}/git/${id}`
const clone = () => git(['clone', '-q', '-o', 'agenthix', remote(), work], os.tmpdir())
async function pushes(branch: string, bytes = 10) {
  fs.writeFileSync(path.join(work, branch), randomBytes(bytes))
  await git(['add', '-A'])
  await git(['commit', '-qm', branch])
  return git(['push', '-q', 'agenthix', `HEAD:${branch}`])
}
const there = (branch: string) => sh(owner.ws, ['branch', '--list', branch]).trim()
const hash = createHash('sha256').update(SECRET).digest('hex')

/** Two processes of the Site, joined as their line joins them. */
function onAnotherMachine() {
  let far!: StreamMux
  const near: StreamMux = new StreamMux('opener', { sendText: t => far.receiveText(t), sendBinary: async b => { far.receiveBinary(Buffer.from(b)) } })
  far = new StreamMux('server', { sendText: t => near.receiveText(t), sendBinary: async b => { near.receiveBinary(Buffer.from(b)) } })
  far.onOpen = (id, _method, params) => {
    const { stream, events } = ContentStream.attach(far, id)
    far.accept(id, events)
    serveGitToSite(stream, params).catch(() => stream.destroy())
  }
  Object.assign(away, { machine: 'agenthix-2', links: { open: (_: string, method: string, params: unknown) => ContentStream.open(near, method, params) } })
}

describe.each([['here', () => {}], ['on another machine', onAnotherMachine]])('a project whose files are %s @SC-2643', (_, place) => {
  beforeEach(place)
  it('is cloned, and takes a push, which is backed up at once', async () => {
    expect(await clone()).toEqual({ ok: true, said: '' })
    expect(fs.readFileSync(path.join(work, 'README.md'), 'utf8')).toBe('hello\n')
    expect(await pushes('mine', 5 * 1024 * 1024)).toEqual({ ok: true, said: '' })
    expect(there('mine')).toBe('mine')
    expect(fs.readdirSync(path.join(owner.root, 'run/back-up-soon'))).toEqual(['p1'])
    expect(new Set(asked.map(a => JSON.stringify(a)))).toEqual(new Set(['fetch', 'push'].map(ask => JSON.stringify({ ask, workspaceId: 'w1', computerId: 'c1', secretHash: hash }))))
  })
  it("keeps a task's branch from a push", async () => {
    await clone()
    expect((await pushes('task')).said).toContain('a task or a conversation')
    expect(fs.existsSync(path.join(owner.root, 'run/back-up-soon'))).toBe(false)
  })
})

it('gives nothing without its secret, to one hq refuses, or of a workspace that is not its project\'s @SC-2640', async () => {
  expect((await fetch(`${url}/git/w1/info/refs?service=git-upload-pack`)).status).toBe(401)
  expect((await git(['ls-remote', remote('w2')], os.tmpdir())).ok).toBe(false)
  refuses = new NotAllowed('released', 403)
  expect((await git(['ls-remote', remote()], os.tmpdir())).said).toContain('403')
})

it('answers nothing but its few calls @SC-2640', async () => {
  for (const [method, at] of [['GET', '/'], ['GET', '/health'], ['POST', '/mcp'], ['GET', '/git/w1/info/refs?service=git-upload-archive'], ['GET', '/git/w1/git-upload-pack'], ['GET', '/git/w1/HEAD'], ['GET', '/git/..%2Fx/info/refs?service=git-upload-pack'], ['GET', '/enter']] as const) {
    expect((await fetch(url + at, { method })).status, `${method} ${at}`).toBe(404)
  }
})

it('lets one in with its ticket, and says what it works on and with @SC-2640', async () => {
  const enter = (body: string) => fetch(`${url}/enter`, { method: 'POST', body })
  const res = await enter(JSON.stringify({ computerId: 'c1', ticket: 't', secretHash: hash }))
  expect([res.status, await res.json()]).toEqual([200, { project: 'Storefront', repositories: [{ id: 'w1', name: 'shop' }], environment: ENVIRONMENT }])
  expect(asked).toEqual([{ ask: 'enter', computerId: 'c1', ticket: 't', secretHash: hash }])
  expect(entered).toEqual([`c1 ${hash}`])
  expect((await enter('{')).status).toBe(400)
  expect((await enter('x'.repeat(10_000))).status).toBe(413)
})

describe('what a Computer saves before it goes @SC-2643', () => {
  /** The Computer's own program (computer/system), run here on the folder its clone is in. */
  const program = path.resolve(import.meta.dirname, '../../../../computer/system/usr/local/lib/agenthix/save-work.mjs')
  const save = () => new Promise<{ saved: { folder: string; branch: string }[]; problems: { folder: string; why: string }[] }>((resolve, reject) => execFile(
    process.execPath, ['-e', `import(process.argv[1]).then(m => console.log(JSON.stringify(m.saveWork(process.argv[2], 'c1234567890'))))`, program, path.dirname(work)],
    { env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } }, (err, out) => (err ? reject(err) : resolve(JSON.parse(out) as never)),
  ))
  const shown = (branch: string, file: string) => sh(owner.ws, ['show', `${branch}:${file}`]).trim()
  const write = (file: string, text: string, tree = work) => fs.writeFileSync(path.join(tree, file), `${text}\n`)
  const commit = async (file: string, tree = work) => {
    write(file, file, tree)
    await git(['add', '-A'], tree)
    await git(['commit', '-qm', file], tree)
  }

  it('is nothing, when Agenthix has it all', async () => {
    await clone()
    expect(await save()).toEqual({ saved: [], problems: [] })
  })

  it('is what is not committed, on its branch, and every branch with commits of its own; and it changes nothing there', async () => {
    await clone()
    await git(['switch', '-qc', 'one'])
    await commit('a.txt')
    await git(['switch', '-qc', 'two'])
    write('new.txt', 'not added')
    write('README.md', 'changed')
    const before = (await git(['status', '--porcelain'])).said
    expect(await save()).toEqual({ saved: [{ folder: 'shop', branch: 'one' }, { folder: 'shop', branch: 'two' }], problems: [] })
    expect([shown('one', 'a.txt'), shown('two', 'new.txt'), shown('two', 'README.md')]).toEqual(['a.txt', 'not added', 'changed'])
    expect((await git(['status', '--porcelain'])).said).toBe(before)
    expect(await save()).toEqual({ saved: [], problems: [] })
  })

  it('goes beside a branch that takes no push, and a branch that has moved on', async () => {
    await clone()
    await commit('on-main.txt')
    expect((await save()).saved).toEqual([{ folder: 'shop', branch: 'saved-c1234567-main' }])
    expect(shown('saved-c1234567-main', 'on-main.txt')).toBe('on-main.txt')
    await commit('again.txt')
    expect((await save()).saved).toEqual([{ folder: 'shop', branch: 'saved-c1234567-main' }])
    await git(['commit', '-q', '--amend', '-m', 'rewritten'])
    expect((await save()).saved).toEqual([{ folder: 'shop', branch: 'saved-c1234567-main-2' }])
  })

  it('counts a further folder of the clone, and commits on no branch', async () => {
    await clone()
    const other = path.join(path.dirname(work), 'elsewhere')
    await git(['worktree', 'add', '-q', '--detach', other])
    await commit('loose.txt', other)
    write('more.txt', 'more', other)
    expect(await save()).toEqual({ saved: [{ folder: 'shop', branch: 'saved-c1234567-no-branch' }], problems: [] })
    expect(shown('saved-c1234567-no-branch', 'more.txt')).toBe('more')
  })

  it('says what could not be saved, and why', async () => {
    await clone()
    await git(['switch', '-qc', 'one'])
    await commit('a.txt')
    refuses = new NotAllowed('released', 403)
    const { saved, problems } = await save()
    expect(saved).toEqual([])
    expect(problems).toEqual([{ folder: 'shop', why: expect.stringContaining('403') as string }])
  })
})

describe('what the Site wants done in a Computer @SC-2640', () => {
  const headers = { authorization: `Basic ${Buffer.from(`c1:${SECRET}`).toString('base64')}` }
  const asks = async (said: object = {}) => {
    const res = await fetch(`${url}/work`, { method: 'POST', headers, body: JSON.stringify(said) })
    return { status: res.status, ...(await res.json() as { errands?: Errand[] }) }
  }

  it('is told it as it asks, and its answer is given to who wanted it', async () => {
    const waiting = asks()
    const wanted = errands.save('c1')
    const { id, ask } = (await waiting).errands![0]!
    expect(ask).toBe('save')
    void asks({ inHand: [id], answers: [{ id, answer: { saved: [{ folder: 'shop', branch: 'one' }], problems: [] } }] }).catch(() => {})
    expect(await wanted).toEqual({ saved: true, branches: [{ folder: 'shop', branch: 'one' }] })
    expect(asked.at(-1)).toEqual({ ask: 'work', computerId: 'c1', secretHash: hash })
  })

  it('is told of one while it does another, and of neither twice', async () => {
    const slow = errands.ask('c1', 'run', { command: 'sleep' }, 5000)
    const [first] = (await asks()).errands!
    expect(first).toMatchObject({ ask: 'run', args: { command: 'sleep' } })
    const waiting = asks({ inHand: [first!.id] })
    const quick = errands.ask('c1', 'read', { path: 'a' }, 5000)
    const { errands: more } = await waiting
    expect(more).toEqual([expect.objectContaining({ ask: 'read' })])
    void asks({ inHand: [first!.id, more![0]!.id], answers: [{ id: more![0]!.id, answer: { text: 'hello' } }] }).catch(() => {})
    expect(await quick).toEqual({ text: 'hello' })
    void asks({ inHand: [first!.id], answers: [{ id: first!.id, answer: { exit: 0 } }] }).catch(() => {})
    expect(await slow).toEqual({ exit: 0 })
  })

  it('is nothing for a while, and then it asks again; one hq refuses is told nothing', async () => {
    expect(await asks()).toEqual({ status: 200, errands: [] })
    refuses = new NotAllowed('released', 403)
    const now = Date.now()
    const later = vi.spyOn(Date, 'now').mockReturnValue(now + 10_001)
    expect((await asks()).status).toBe(403)
    later.mockRestore()
  })

  it('is told it again when it was lost on the way, and another\'s answer or a strange one saves nothing', async () => {
    const wanted = errands.save('c1')
    const { id } = (await asks()).errands![0]!
    expect((await asks({ answers: [{ id: 'another', answer: { saved: [], problems: [] } }] })).errands![0]!.id).toBe(id)
    void asks({ answers: [{ id, answer: 'all fine' }] }).catch(() => {})
    expect(await wanted).toEqual({ saved: false, branches: [], why: 'The Computer did not answer.' })
    expect(await errands.save('c2', 50)).toMatchObject({ saved: false })
  })
})
