import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { PLACE_UPLOAD_MAX_BYTES, type LocationRef } from '@agenthix/core'
import { uploadFile } from '../uploadFileWrite'
import { getCodeDir, getFilesDir, getTaskDir, placeContainerDir } from '../paths'

let root: string
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'upload-file-')))
  process.env.SITE_ROOT = root
  await fs.mkdir(placeContainerDir('project', 'p1'), { recursive: true })
})
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }) })

const files: LocationRef = { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }
const task: LocationRef = { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: 't1' }
const body = Buffer.from('a table')
const put = (name: string, folder = '', at: LocationRef = files, b: Buffer = body, size = b.length) =>
  uploadFile({ loc: at, folder, name, size }, b)

describe('location.uploadFile: one new file by the checked write @SC-2268', () => {
  it('writes into the folder, making it where missing, and answers its path', async () => {
    expect(await put('data.csv', 'reports/q3')).toEqual({ name: 'data.csv', path: 'reports/q3/data.csv' })
    expect(await fs.readFile(path.join(getFilesDir('project', 'p1'), 'reports/q3/data.csv'), 'utf-8')).toBe('a table')
  })

  it("writes into a task's folder, a file of any name", async () => {
    expect(await put('notes', '', task)).toEqual({ name: 'notes', path: 'notes' })
    expect(await fs.readFile(path.join(getTaskDir('project', 'p1', 't1'), 'notes'), 'utf-8')).toBe('a table')
  })

  it('never overwrites: a taken name is numbered, with or without an extension', async () => {
    await put('shot.png')
    await put('notes')
    expect(await put('shot.png', '', files, Buffer.from('second'))).toEqual({ name: 'shot (2).png', path: 'shot (2).png' })
    expect(await put('notes')).toEqual({ name: 'notes (2)', path: 'notes (2)' })
    expect(await fs.readFile(path.join(getFilesDir('project', 'p1'), 'shot.png'), 'utf-8')).toBe('a table')
  })

  it('does not follow a link planted under the name, and writes beside it', async () => {
    const dir = getFilesDir('project', 'p1')
    await fs.mkdir(dir, { recursive: true })
    const outside = path.join(root, 'outside.txt')
    await fs.writeFile(outside, 'keep')
    await fs.symlink(outside, path.join(dir, 'shot.png'))
    expect(await put('shot.png')).toEqual({ name: 'shot (2).png', path: 'shot (2).png' })
    expect(await fs.readFile(outside, 'utf-8')).toBe('keep')
  })

  it('refuses a link standing for a folder of the path, writing nothing through it', async () => {
    const dir = getFilesDir('project', 'p1')
    await fs.mkdir(dir, { recursive: true })
    const elsewhere = path.join(root, 'elsewhere')
    await fs.mkdir(elsewhere)
    await fs.symlink(elsewhere, path.join(dir, 'reports'))
    await expect(put('a.csv', 'reports')).rejects.toThrow(/location-file\/refused/)
    expect(await fs.readdir(elsewhere)).toEqual([])
  })

  it("refuses a link standing for the location's own folder", async () => {
    const elsewhere = path.join(root, 'elsewhere')
    await fs.mkdir(elsewhere)
    await fs.mkdir(path.join(placeContainerDir('project', 'p1'), 'tasks'), { recursive: true })
    await fs.symlink(elsewhere, getTaskDir('project', 'p1', 't1'))
    await expect(put('a.csv', '', task)).rejects.toThrow(/location-file\/refused/)
    expect(await fs.readdir(elsewhere)).toEqual([])
  })

  it.each([
    ['a climb', '../escape.png'],
    ['a separator', 'a/b.png'],
    ['a backslash', 'a\\b.png'],
    ['a control character', 'a\u0001.png'],
    ['a dot name', '..'],
    ['no name', ''],
  ])('refuses a name with %s', async (_why, name) => {
    await expect(put(name)).rejects.toThrow(/location-file\/invalid/)
  })

  it.each([['an absolute folder', '/etc'], ['a climbing folder', 'a/../..'], ['a doubled slash', 'a//b']])('refuses %s', async (_why, folder) => {
    await expect(put('a.csv', folder)).rejects.toThrow(/location-file\/invalid/)
    expect(await fs.readdir(placeContainerDir('project', 'p1'))).toEqual([])
  })

  it('writes nothing when the stream ends short or runs long', async () => {
    await expect(put('a.csv', '', files, body, body.length + 1)).rejects.toThrow(/location-file\/invalid/)
    await expect(put('a.csv', '', files, body, body.length - 1)).rejects.toThrow(/location-file\/invalid/)
    expect(await fs.readdir(placeContainerDir('project', 'p1'))).toEqual([])
  })

  it('refuses a size over the limit at the wire', async () => {
    await expect(uploadFile({ loc: files, folder: '', name: 'a', size: PLACE_UPLOAD_MAX_BYTES + 1 }, Buffer.alloc(0)))
      .rejects.toThrow(/location-file\/invalid/)
  })

  it("refuses a repository workspace, whose files are its branch's, writing nothing", async () => {
    await fs.mkdir(path.join(getCodeDir({ ownerType: 'project', ownerId: 'p1', workspaceId: 'w1' }), '.git'), { recursive: true })
    const repo: LocationRef = { ownerType: 'project', ownerId: 'p1', workspaceId: 'w1', taskId: null }
    await expect(put('a.csv', '', repo)).rejects.toThrow(/location-file\/refused/)
    expect(await fs.readdir(placeContainerDir('project', 'p1'))).toEqual([])
  })

  it("refuses a place whose folder is not on this site", async () => {
    const other: LocationRef = { ownerType: 'project', ownerId: 'p2', workspaceId: null, taskId: null }
    await expect(put('a.csv', '', other)).rejects.toThrow(/location-file\/not_found/)
  })
})
