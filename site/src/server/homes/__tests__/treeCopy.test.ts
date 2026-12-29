import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { NotTheSame } from '../treeCheck'
import { CannotCopy, receiveTrees, removeTree, sendTrees, type Sent } from '../treeCopy'

let base: string
let from: string
let into: string
const FOLDERS = ['projects/p1', 'homes/users/ann/p1']
const long = new Date(Date.now() - 3600_000)

beforeEach(async () => {
  base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tree-copy-')))
  from = path.join(base, 'from')
  into = path.join(base, 'into')
  await fs.mkdir(path.join(from, 'projects/p1/container/files/deep'), { recursive: true })
  await fs.mkdir(path.join(from, 'homes/users/ann/p1'), { recursive: true })
  await fs.mkdir(into)
  await fs.writeFile(path.join(from, 'projects/p1/container/files/a.txt'), 'one')
  await fs.writeFile(path.join(from, 'projects/p1/container/files/deep/run.sh'), 'echo hi', { mode: 0o755 })
  await fs.writeFile(path.join(from, 'projects/p1/container/files/empty'), '')
  await fs.writeFile(path.join(from, 'homes/users/ann/p1/login'), 'x'.repeat(700_000), { mode: 0o600 })
})
afterEach(async () => {
  await fs.chmod(path.join(from, 'projects/p1/container/files/deep'), 0o755).catch(() => {})
  await fs.chmod(path.join(into, 'projects/p1/container/files/deep'), 0o755).catch(() => {})
  await fs.rm(base, { recursive: true, force: true })
})

/** How many bytes were sent; cut into odd pieces on the way. */
async function copy(sent: Sent, { last = false, folders = FOLDERS, allowed = (f: string) => FOLDERS.includes(f), during = async () => {}, spoil = (b: Buffer) => b, changed = new Set<string>() } = {}): Promise<number> {
  const parts: Buffer[] = []
  let bytes = 0
  await sendTrees(from, folders, sent, async b => {
    parts.push(spoil(Buffer.from(b)))
    bytes += b.length
    await during()
  }, { changed, last })
  const all = Buffer.concat(parts)
  async function* cut() { for (let i = 0; i < all.length; i += 7_919) yield all.subarray(i, i + 7_919) }
  await receiveTrees(cut(), into, allowed, last)
  return bytes
}
const read = (at: string) => fs.readFile(path.join(into, at), 'utf8')
const F = 'projects/p1/container/files'

it('copies files, folders and links as they are, and follows no link @SC-2638', async () => {
  await fs.writeFile(path.join(base, 'secret'), 'not for them')
  await fs.symlink(base, path.join(from, F, 'out'))
  await fs.symlink('a.txt', path.join(from, F, 'near'))
  await fs.utimes(path.join(from, F, 'a.txt'), long, long)
  await fs.chmod(path.join(from, F, 'deep'), 0o555)
  await copy(new Map(), { last: true })
  expect(await read(`${F}/a.txt`)).toBe('one')
  expect(await read(`${F}/empty`)).toBe('')
  expect((await read('homes/users/ann/p1/login')).length).toBe(700_000)
  expect(await fs.readlink(path.join(into, F, 'out'))).toBe(base)
  expect(await fs.readlink(path.join(into, F, 'near'))).toBe('a.txt')
  expect((await fs.stat(path.join(into, F, 'a.txt'))).mtimeMs).toBeCloseTo(long.getTime(), 0)
  expect((await fs.stat(path.join(into, F, 'deep/run.sh'))).mode & 0o777).toBe(0o755)
  expect((await fs.stat(path.join(into, F, 'deep'))).mode & 0o777).toBe(0o555)
  // Copied again onto one that is closed to writing, and removed.
  await copy(new Map())
  expect(await read(`${F}/deep/run.sh`)).toBe('echo hi')
  await copy(new Map(), { last: true })
  await removeTree(path.join(into, 'projects'))
  expect(await fs.readdir(into)).toEqual(['homes'])
  expect(await fs.readdir(base)).toContain('secret')
})

it('sends again only what changed, also when it was made to look the same, and removes what is gone @SC-2638', async () => {
  const sent: Sent = new Map()
  await copy(sent)
  // Just written, so not yet taken as settled; as it would be seconds later:
  for (const at of ['a.txt', 'deep/run.sh', 'empty']) {
    const s = await fs.lstat(path.join(from, F, at), { bigint: true })
    sent.set(`${F}/${at}`, `${s.ino} ${s.size} ${s.mode} ${s.ctimeNs}`)
  }
  const login = await fs.lstat(path.join(from, 'homes/users/ann/p1/login'), { bigint: true })
  sent.set('homes/users/ann/p1/login', `${login.ino} ${login.size} ${login.mode} ${login.ctimeNs}`)
  expect(await copy(sent)).toBeLessThan(2_000)

  const { mtime } = await fs.stat(path.join(from, F, 'a.txt'))
  await fs.writeFile(path.join(from, F, 'a.txt'), 'two')
  await fs.utimes(path.join(from, F, 'a.txt'), mtime, mtime)
  await fs.rm(path.join(from, F, 'deep'), { recursive: true })
  await fs.writeFile(path.join(from, F, 'deep'), 'a file now')
  await fs.rm(path.join(from, F, 'empty'))
  await copy(sent, { last: true })
  expect(await read(`${F}/a.txt`)).toBe('two')
  expect(await read(`${F}/deep`)).toBe('a file now')
  expect((await fs.readdir(path.join(into, F))).sort()).toEqual(['a.txt', 'deep'])
  expect((await read('homes/users/ann/p1/login')).length).toBe(700_000)
})

it('takes a file just written as one that may still change @SC-2638', async () => {
  const sent: Sent = new Map()
  await copy(sent)
  expect(sent.size).toBe(0)
})

it('leaves out a folder that is gone since, with what an earlier copy had of it @SC-2638', async () => {
  await copy(new Map())
  await fs.rm(path.join(from, 'homes/users/ann'), { recursive: true })
  await copy(new Map(), { last: true })
  expect(await fs.readdir(path.join(into, 'homes/users')).catch(() => [])).toEqual([])
  expect(await read(`${F}/a.txt`)).toBe('one')
})

it('goes on when a file becomes shorter or goes while it is read @SC-2638', async () => {
  let done = false
  await copy(new Map(), { during: async () => {
    if (done) return
    done = true
    await fs.truncate(path.join(from, 'homes/users/ann/p1/login'), 10)
    await fs.rm(path.join(from, F, 'a.txt'))
  } })
  expect(await read(`${F}/deep/run.sh`)).toBe('echo hi')
})

it('writes nowhere but in the folders it was told of, whatever the copy says @SC-2638', async () => {
  const frames = (...of: object[]) => (async function* () {
    for (const f of of) {
      const text = Buffer.from(JSON.stringify(f))
      const length = Buffer.alloc(4)
      length.writeUInt32BE(text.length)
      yield Buffer.concat([length, text])
    }
  })()
  const take = (...of: object[]) => receiveTrees(frames(...of), into, f => FOLDERS.includes(f), true)
  const top = { t: 'folders', folders: ['projects/p1'] }
  await expect(take({ t: 'folders', folders: ['projects/p2'] })).rejects.toThrow('not to be copied')
  await expect(take(top, { t: 'dir', path: 'projects/p1/../../x', mode: 0o755, names: [] })).rejects.toThrow('not a plain one')
  await expect(take(top, { t: 'file', path: 'projects/p1/a', mode: 0o644, size: 0, mtimeMs: 0 })).rejects.toThrow('outside its folders')
  // A link there is replaced by the folder of its name, never written through.
  await fs.mkdir(path.join(base, 'elsewhere'))
  await expect(take(top, { t: 'dir', path: 'projects/p1', mode: 0o755, names: ['x'] }, { t: 'link', path: 'projects/p1/x', to: path.join(base, 'elsewhere') },
    { t: 'file', path: 'projects/p1/x/in', mode: 0o644, size: 0, mtimeMs: 0 })).rejects.toThrow('outside its folders')
  expect(await fs.readdir(path.join(base, 'elsewhere'))).toEqual([])
  await expect(take(top, { t: 'dir', path: 'projects/p1', mode: 0o755, names: [] })).rejects.toThrow('ended before it was whole')
})

it.runIf(process.platform === 'linux')("refuses a file whose name can't be read, rather than leave it behind @SC-2638", async () => {
  await fs.writeFile(Buffer.concat([Buffer.from(path.join(from, F) + '/'), Buffer.from([0xff, 0xfe])]), 'x')
  await expect(copy(new Map())).rejects.toThrow(CannotCopy)
})

it('refuses a file that is not the same when it is read back @SC-2638', async () => {
  const spoil = (b: Buffer) => { if (b.toString() === 'one') b.write('two'); return b }
  await expect(copy(new Map(), { spoil })).rejects.toThrow(NotTheSame)
})

it('refuses a last copy that is not whole @SC-2638', async () => {
  const sent: Sent = new Map()
  await fs.utimes(path.join(from, F, 'a.txt'), long, long)
  await copy(sent)
  // Known as sent, and gone from the copy since: only the names in its folder tell.
  const { ino, size, mode, ctimeNs } = await fs.lstat(path.join(from, F, 'a.txt'), { bigint: true })
  sent.set(`${F}/a.txt`, `${ino} ${size} ${mode} ${ctimeNs}`)
  await fs.rm(path.join(into, F, 'a.txt'))
  await expect(copy(sent, { last: true })).rejects.toThrow(NotTheSame)
})

it('reads back on both sides what changed since the first copy, also what an earlier copy than the last sent', async () => {
  const [sent, changed]: [Sent, Set<string>] = [new Map(), new Set()]
  const settle = async () => {
    for (const at of [`${F}/a.txt`, `${F}/deep/run.sh`, `${F}/empty`, 'homes/users/ann/p1/login']) {
      const { ino, size, mode, ctimeNs } = await fs.lstat(path.join(from, at), { bigint: true })
      sent.set(at, `${ino} ${size} ${mode} ${ctimeNs}`)
    }
  }
  await copy(sent, { changed })
  changed.clear()
  await settle()
  await fs.writeFile(path.join(from, F, 'a.txt'), 'two')
  await fs.symlink('a.txt', path.join(from, F, 'near'))
  await copy(sent, { changed })
  expect([...changed].sort()).toEqual([`${F}/a.txt`, `${F}/near`])
  await settle()
  // Sent already, so the last copy sends it no more; it differs there all the same.
  await fs.writeFile(path.join(into, F, 'a.txt'), 'too')
  await expect(copy(sent, { changed, last: true })).rejects.toThrow(`${F}/a.txt is not the same as`)
  await fs.writeFile(path.join(into, F, 'a.txt'), 'two')
  await copy(sent, { changed, last: true })
  // What is no longer there is not looked for.
  await settle()
  await fs.rm(path.join(from, F, 'a.txt'))
  await copy(sent, { changed, last: true })
  expect([...changed]).toEqual([`${F}/near`])
})

it('gives no copy when a file changes after it was sent', async () => {
  let frames = 0
  const late = async () => { if (++frames > 1 && (await fs.readFile(path.join(from, F, 'a.txt'), 'utf8')) === 'one' && late.sent) await fs.writeFile(path.join(from, F, 'a.txt'), 'two') }
  late.sent = false
  const spoil = (b: Buffer) => { if (b.toString() === 'one') late.sent = true; return b }
  await expect(copy(new Map(), { last: true, spoil, during: late })).rejects.toThrow(NotTheSame)
})
