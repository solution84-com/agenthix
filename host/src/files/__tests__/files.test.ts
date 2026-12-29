import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SERVED_DONE, SERVED_LIST, servedList, type ServedFolder } from '@agenthix/core'
import { exportsFor } from '../exports'
import { FilesServer } from '../server'

const [B, C] = ['10.42.1.0', '10.42.2.0']

describe('what the file server is told @SC-2625', () => {
  it("serves each folder to the machine that uses it alone, for writing where a container may write", () => {
    const lines = exportsFor([{ folder: 'projects/p1/container', to: B }, { folder: 'homes/projects/p1', to: B }, { folder: 'homes/projects/p1', to: C }], [B, C]).trim().split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatch(/^\/served 10\.42\.1\.0\(ro,fsid=0,.*\) 10\.42\.2\.0\(ro,fsid=0,/)
    expect(lines[1]).toMatch(/^\/served\/homes\/projects\/p1 10\.42\.1\.0\(rw,.*\) 10\.42\.2\.0\(rw,/)
    expect(lines[2]).toMatch(/^\/served\/projects\/p1\/container 10\.42\.1\.0\(rw,/)
    expect(lines[2]).not.toContain(C)
    for (const l of lines) expect(l).toContain('all_squash,anonuid=1001,anongid=1001')
  })

  it("serves nothing to an address that is none of the Site's machines", () => {
    expect(exportsFor([{ folder: 'homes/projects/p1', to: '10.42.9.0' }], [B])).not.toContain('homes')
    expect(exportsFor([{ folder: 'homes/projects/p1', to: B }], []).trim()).toBe('')
  })
})

it("serves all of a machine's folder to the Site's first one alone, and only when it is one of its machines @SC-2625", () => {
  const all = exportsFor([], [B, C], B).split('\n').find(l => l.startsWith('/served/.whole'))
  expect(all).toMatch(/^\/served\/\.whole 10\.42\.1\.0\(rw,/)
  expect(all).not.toContain(C)
  expect(exportsFor([], [C], B)).not.toContain('.whole')
  expect(exportsFor([], [B, C])).not.toContain('.whole')
})

describe('keeping it as the list says @SC-2625', () => {
  let root: string
  let ran: string[]
  let server: FilesServer
  const exportsNow = () => fs.readFileSync(path.join(root, 'exports'), 'utf8')
  const say = (folders: ServedFolder[]) => {
    const text = servedList(folders)
    fs.writeFileSync(path.join(root, SERVED_LIST), text)
    return createHash('sha256').update(text).digest('hex')
  }
  const done = () => (JSON.parse(fs.readFileSync(path.join(root, SERVED_DONE), 'utf8')) as { list: string }).list

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'files-server-')))
    for (const d of ['run', 'homes/projects/p1', 'homes/projects/p2', 'projects/p1/code']) fs.mkdirSync(path.join(root, d), { recursive: true })
    ran = []
    server = new FilesServer({
      root, clients: [B], exportsFile: path.join(root, 'exports'), served: path.join(root, 'served'), log: () => {},
      run: (command, args) => { ran.push([command, ...args].join(' ').replaceAll(root, '')); return Promise.resolve({ code: 0, stderr: '' }) },
    })
  })
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

  it('adds a folder, says so, and takes it away again', async () => {
    const list = say([{ folder: 'homes/projects/p1', to: B }])
    expect(await server.look()).toBe(true)
    expect(ran).toEqual(['mount --bind /homes/projects/p1 /served/homes/projects/p1', 'exportfs -ra', 'exportfs -f'])
    expect(done()).toBe(list)
    expect(await server.look()).toBe(false)
    ran = []
    const none = say([])
    await server.look()
    // Withdrawn before it is unmounted, so nothing is asked of an empty folder in its place.
    expect(ran).toEqual(['exportfs -ra', 'exportfs -f', 'umount -l /served/homes/projects/p1'])
    expect(exportsNow()).not.toContain('homes')
    expect(done()).toBe(none)
  })

  it('serves the empty folder before there is a list, so that a machine can mount it', async () => {
    expect(await server.look()).toBe(true)
    expect(exportsNow().trim().split('\n')).toEqual([expect.stringMatching(/^\/served 10\.42\.1\.0\(ro,fsid=0,/)])
    expect(await server.look()).toBe(false)
    const list = say([{ folder: 'homes/projects/p1', to: B }])
    await server.look()
    expect(done()).toBe(list)
  })

  it('shows no machine the empty folder one is mounted on, until it is served and once it no longer is', async () => {
    const parent = path.join(root, 'served/homes/projects')
    const open = () => fs.existsSync(parent) && (fs.statSync(parent).mode & 0o005) === 0o005
    const during: boolean[] = []
    let fails = true
    const watched = new FilesServer({
      root, clients: [B], exportsFile: path.join(root, 'exports'), served: path.join(root, 'served'), log: () => {},
      run: c => { during.push(open()); return Promise.resolve({ code: Number(fails && c === 'exportfs'), stderr: 'no' }) },
    })
    say([{ folder: 'homes/projects/p1', to: B }])
    await expect(watched.look()).rejects.toThrow('no')
    expect(open()).toBe(false)
    fails = false
    await watched.look()
    expect(open()).toBe(true)
    say([])
    await watched.look()
    expect(during.every(seen => !seen)).toBe(true)
    expect(fs.readdirSync(parent)).toEqual([])
  })

  it('serves nothing a link leads to', async () => {
    fs.symlinkSync(path.join(root, 'projects/p1/code'), path.join(root, 'projects/p1/container'))
    say([{ folder: 'projects/p1/container', to: B }])
    await server.look()
    expect(ran.filter(l => l.startsWith('mount'))).toEqual([])
    expect(exportsNow()).not.toContain('container')
  })

  it('keeps what it serves when the list is not one it knows', async () => {
    say([{ folder: 'homes/projects/p1', to: B }])
    await server.look()
    const before = exportsNow()
    say([{ folder: 'projects/p1/knowledge', to: B }])
    expect(await server.look()).toBe(false)
    expect(exportsNow()).toBe(before)
  })

  it('does not say it is done when the kernel refused', async () => {
    const list = say([{ folder: 'homes/projects/p1', to: B }])
    const refusing = new FilesServer({ root, clients: [B], exportsFile: path.join(root, 'exports'), served: path.join(root, 'served'), log: () => {}, run: c => Promise.resolve({ code: Number(c === 'exportfs'), stderr: 'no' }) })
    await expect(refusing.look()).rejects.toThrow('exportfs -ra: no')
    expect(fs.existsSync(path.join(root, SERVED_DONE))).toBe(false)
    expect(list).toBeTruthy()
  })
})
