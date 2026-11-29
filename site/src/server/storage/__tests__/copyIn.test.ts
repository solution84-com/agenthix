/**
 * The copy-in rule (storage spec section 10, security rule 5): a copy out of an agent-writable folder is read by the
 * walk and refused whole at a symbolic link, a hard link, a special file, an oversized file, too many files or a path
 * that steps out; and is written new, never over anything, writing nothing when refused.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { COPY_IN_MAX_DEPTH, COPY_IN_MAX_FILE_BYTES, COPY_IN_MAX_FILES } from '@agenthix/core'
import { CopyInRefused, readCopyIn, writeCopyIn } from '../copyIn'
import { closeDir, openRoot } from '../../../agents/runtime/safeTree'

let root: string
let container: string
let src: string
let dest: string

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'copy-in-')))
  container = path.join(root, 'projects', 'p1', 'container')
  src = path.join(container, 'clones', 'work')
  dest = path.join(root, 'protected')
  await fs.mkdir(path.join(src, 'images'), { recursive: true })
  await fs.mkdir(dest, { recursive: true })
  await fs.writeFile(path.join(src, 'index.html'), '<h1>hi</h1>')
  await fs.writeFile(path.join(src, 'images', 'a.png'), 'png')
  await fs.writeFile(path.join(root, 'secret.txt'), 'secret')
})

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

const fromWork = () => readCopyIn({ base: container, rel: 'clones/work' })

async function refusalOf(p: Promise<unknown>) {
  const err = await p.then(() => null, (e: unknown) => e)
  expect(err).toBeInstanceOf(CopyInRefused)
  return (err as CopyInRefused).refusal
}

async function intoDest<T>(work: (dir: Awaited<ReturnType<typeof openRoot>>) => Promise<T>): Promise<T> {
  const dir = await openRoot(dest)
  try {
    return await work(dir)
  } finally {
    await closeDir(dir)
  }
}

describe('readCopyIn: the walk @SC-2267 @SC-2272', () => {
  it('reads every regular file, by its path inside the copy', async () => {
    const files = await fromWork()
    expect(files.map(f => [f.path, f.bytes.toString()])).toEqual([['images/a.png', 'png'], ['index.html', '<h1>hi</h1>']])
  })

  it('reads a missing folder as no files', async () => {
    expect(await readCopyIn({ base: container, rel: 'clones/none' })).toEqual([])
  })

  it('refuses a symbolic link inside, even one that stays inside, naming it', async () => {
    await fs.symlink('index.html', path.join(src, 'alias.html'))
    expect(await refusalOf(fromWork())).toMatchObject({ entry: 'alias.html', reason: 'symbolic_link' })
  })

  it('refuses a symbolic link out, and reads nothing it leads to', async () => {
    await fs.symlink(path.join(root, 'secret.txt'), path.join(src, 'images', 'leak.txt'))
    const refusal = await refusalOf(fromWork())
    expect(refusal).toMatchObject({ entry: 'images/leak.txt', reason: 'symbolic_link' })
    expect(JSON.stringify(refusal)).not.toContain(root)
  })

  it('refuses a folder on the way to the root that is a symbolic link', async () => {
    await fs.rm(path.join(container, 'clones'), { recursive: true })
    await fs.mkdir(path.join(root, 'elsewhere', 'work'), { recursive: true })
    await fs.symlink(path.join(root, 'elsewhere'), path.join(container, 'clones'))
    await expect(fromWork()).rejects.toBeInstanceOf(CopyInRefused)
  })

  it('refuses a file with a second hard link, wherever its other name is', async () => {
    await fs.link(path.join(root, 'secret.txt'), path.join(src, 'hard.txt'))
    expect(await refusalOf(fromWork())).toMatchObject({ entry: 'hard.txt', reason: 'hard_link' })
  })

  it('refuses a special file rather than skipping it', async () => {
    execFileSync('mkfifo', [path.join(src, 'pipe')])
    expect(await refusalOf(fromWork())).toMatchObject({ entry: 'pipe', reason: 'not_a_file' })
  })

  it('refuses a file larger than the cap, by the bytes read', async () => {
    const big = path.join(src, 'big.bin')
    await fs.writeFile(big, '')
    await fs.truncate(big, COPY_IN_MAX_FILE_BYTES + 1)
    expect(await refusalOf(fromWork())).toMatchObject({ entry: 'big.bin', reason: 'too_large' })
  })

  it('refuses more files than the cap', async () => {
    const many = path.join(src, 'many')
    await fs.mkdir(many)
    await Promise.all(Array.from({ length: COPY_IN_MAX_FILES }, (_, i) => fs.writeFile(path.join(many, `f${i}`), '')))
    expect(await refusalOf(fromWork())).toMatchObject({ reason: 'too_many' })
  })

  it('refuses a chain of folders deeper than the limit before walking to its end, even with no file in it', async () => {
    const deep = path.join(src, ...Array.from({ length: COPY_IN_MAX_DEPTH + 5 }, () => 'd'))
    await fs.mkdir(deep, { recursive: true })
    expect(await refusalOf(fromWork())).toMatchObject({ reason: 'bad_path' })
  })

  it('refuses more empty folders than the cap', async () => {
    const wide = path.join(src, 'wide')
    await fs.mkdir(wide)
    await Promise.all(Array.from({ length: COPY_IN_MAX_FILES + 1 }, (_, i) => fs.mkdir(path.join(wide, `d${i}`))))
    expect(await refusalOf(fromWork())).toMatchObject({ reason: 'too_many' })
  })

  it('refuses a name that is not a plain one', async () => {
    await fs.writeFile(path.join(src, 'a\\b'), 'x')
    expect(await refusalOf(fromWork())).toMatchObject({ entry: 'a\\b', reason: 'bad_path' })
  })
})

describe('writeCopyIn: written new, refused whole', () => {
  it('writes each file new, making its folders', async () => {
    await intoDest(dir => writeCopyIn(dir, [{ path: 'index.html', bytes: Buffer.from('x') }, { path: 'images/a.png', bytes: Buffer.from('y') }]))
    expect(await fs.readFile(path.join(dest, 'images', 'a.png'), 'utf8')).toBe('y')
    const st = await fs.stat(path.join(dest, 'index.html'))
    expect(st.nlink).toBe(1)
  })

  it('writes nothing for a list with a path that steps out, or an absolute one', async () => {
    for (const bad of ['../escape.txt', '/abs.txt', 'a/../../x']) {
      const refusal = await refusalOf(intoDest(dir => writeCopyIn(dir, [{ path: 'ok.txt', bytes: Buffer.from('x') }, { path: bad, bytes: Buffer.from('x') }])))
      expect(refusal).toMatchObject({ entry: bad, reason: 'bad_path' })
    }
    expect(await fs.readdir(dest)).toEqual([])
    expect(await fs.readdir(root)).not.toContain('escape.txt')
  })

  it('never overwrites, and removes what it wrote when it meets a name already there', async () => {
    await fs.writeFile(path.join(dest, 'b.txt'), 'kept')
    const refusal = await refusalOf(intoDest(dir => writeCopyIn(dir, [{ path: 'a.txt', bytes: Buffer.from('x') }, { path: 'b.txt', bytes: Buffer.from('y') }])))
    expect(refusal).toMatchObject({ entry: 'b.txt', reason: 'twice' })
    expect(await fs.readFile(path.join(dest, 'b.txt'), 'utf8')).toBe('kept')
    expect(await fs.readdir(dest)).toEqual(['b.txt'])
  })

  it('never writes through a symbolic link at a name or a folder on the way', async () => {
    await fs.symlink(path.join(root, 'secret.txt'), path.join(dest, 'a.txt'))
    await fs.symlink(root, path.join(dest, 'sub'))
    await expect(intoDest(dir => writeCopyIn(dir, [{ path: 'a.txt', bytes: Buffer.from('x') }]))).rejects.toBeInstanceOf(CopyInRefused)
    await expect(intoDest(dir => writeCopyIn(dir, [{ path: 'sub/b.txt', bytes: Buffer.from('x') }]))).rejects.toBeInstanceOf(CopyInRefused)
    expect(await fs.readFile(path.join(root, 'secret.txt'), 'utf8')).toBe('secret')
    expect(await fs.readdir(root)).not.toContain('b.txt')
  })

  it('copies what the walk read into a protected place, the files new and unlinked from their source', async () => {
    const files = await fromWork()
    await intoDest(dir => writeCopyIn(dir, files))
    const [a, b] = await Promise.all([fs.stat(path.join(src, 'index.html')), fs.stat(path.join(dest, 'index.html'))])
    expect(b.ino).not.toBe(a.ino)
    expect(await fs.readFile(path.join(dest, 'index.html'), 'utf8')).toBe('<h1>hi</h1>')
  })
})
