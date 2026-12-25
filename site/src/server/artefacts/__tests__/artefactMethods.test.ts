/**
 * The site's side of the artefact tools (artefacts spec section 4; storage spec section 10): a working copy is read
 * only through the open-folder walk and only for a run that is going here; published files are written by the checked
 * write, into the run's working folder or a folder under the place's `container/`, never over anything and never
 * through a link (security rules 4 and 5).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { encodeBundleFrame, readBundle, type ArtefactPlaceResult } from '@agenthix/core'
import type { ContainerKey } from '../../../agents/runtime/containerTypes'
import { collect, numberedName, place } from '../artefactMethods'
import { forgetRunScratch, registerRunScratch, releaseRunScratch, runScratchFor } from '../runScratch'


const KEY = { scope: 'storage', ownerType: 'project', ownerId: 'p1', mode: 'rw', runner: { kind: 'person', userId: 'u1' } } as ContainerKey
const ART = '20261123T101500123Z-9c8d7e6f'
const RUN = { runId: 'run1', sessionId: 's1' }

let root: string
let scratch: string
let working: string
let container: string
const enc = (s: string) => new TextEncoder().encode(s)

function bundle(files: Record<string, string>): Uint8Array {
  const parts = [
    ...Object.entries(files).map(([p, t]) => encodeBundleFrame({ t: 'file', path: p, size: enc(t).length }, enc(t))),
    encodeBundleFrame({ t: 'end' }),
  ]
  return Buffer.concat(parts)
}

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'artefacts-')))
  process.env.SITE_ROOT = root
  delete process.env.AGENT_CONTAINER_ISOLATION
  forgetRunScratch()
  await registerRunScratch(RUN.runId, RUN.sessionId, KEY)
  scratch = runScratchFor(KEY)
  working = path.join(scratch, RUN.sessionId, RUN.runId, ART)
  container = path.join(root, 'projects', 'p1', 'container')
  await fs.mkdir(working, { recursive: true })
  await fs.mkdir(path.join(container, 'files'), { recursive: true })
  await fs.writeFile(path.join(root, 'secret.txt'), 'secret')
})

afterEach(async () => {
  delete process.env.SITE_ROOT
  forgetRunScratch()
  await fs.rm(root, { recursive: true, force: true })
})

const collected = async (known: { path: string; sha256: string }[] = []) =>
  readBundle(await collect({ ...RUN, artefactId: ART, known }), 1 << 24)

describe('artefact.collect @SC-2243 @SC-2272', () => {
  it("answers the working copy's manifest and the bytes hq does not already hold", async () => {
    await fs.mkdir(path.join(working, 'images'))
    await fs.writeFile(path.join(working, 'index.html'), '<h1>hi</h1>')
    await fs.writeFile(path.join(working, 'images', 'logo.png'), 'png')
    const first = await collected()
    expect(first.map(f => f.header.t)).toEqual(['manifest', 'file', 'file', 'end'])
    const manifest = first[0].header
    if (manifest.t !== 'manifest') throw new Error('no manifest')
    expect(manifest.files.map(f => f.path).sort()).toEqual(['images/logo.png', 'index.html'])
    const index = manifest.files.find(f => f.path === 'index.html')!
    const again = await collected([{ path: 'index.html', sha256: index.sha256 }])
    expect(again.filter(f => f.header.t === 'file').map(f => (f.header as { path: string }).path)).toEqual(['images/logo.png'])
  })

  it('refuses a working copy holding a symbolic link or a second hard link, sending nothing of it (security rule 4)', async () => {
    await fs.writeFile(path.join(working, 'index.html'), 'x')
    await fs.symlink(path.join(root, 'secret.txt'), path.join(working, 'creds'))
    const linked = await collected()
    expect(linked).toHaveLength(1)
    expect(linked[0].header).toMatchObject({ t: 'refused', code: 'copy_in', refusal: { entry: 'creds', reason: 'symbolic_link' } })

    await fs.rm(path.join(working, 'creds'))
    await fs.link(path.join(root, 'secret.txt'), path.join(working, 'hard'))
    expect((await collected())[0].header).toMatchObject({ t: 'refused', refusal: { entry: 'hard', reason: 'hard_link' } })
  })

  it('refuses a working folder that is itself a link, and a run that is not going here', async () => {
    await fs.rm(working, { recursive: true })
    await fs.symlink(root, working)
    expect((await collected())[0].header).toMatchObject({ t: 'refused' })
    expect(readBundle(await collect({ runId: 'other', sessionId: 's1', artefactId: ART, known: [] }), 1 << 20)[0].header)
      .toMatchObject({ t: 'refused', code: 'run_not_here' })
    expect(readBundle(await collect({ runId: 'run1', sessionId: 'not-its', artefactId: ART, known: [] }), 1 << 20)[0].header)
      .toMatchObject({ t: 'refused', code: 'run_not_here' })
  })

  it("refuses a conversation's folder that is a link, never following it to another conversation's", async () => {
    await fs.mkdir(path.join(scratch, 'other', RUN.runId, ART), { recursive: true })
    await fs.writeFile(path.join(scratch, 'other', RUN.runId, ART, 'index.html'), 'theirs')
    await fs.rm(path.join(scratch, RUN.sessionId), { recursive: true })
    await fs.symlink(path.join(scratch, 'other'), path.join(scratch, RUN.sessionId))
    expect((await collected())[0].header).toMatchObject({ t: 'refused', code: 'copy_in' })
    const r = await place({ artefactId: ART, into: { kind: 'working', ...RUN } }, bundle({ 'index.html': 'a' }))
    expect(r.ok).toBe(false)
    expect(await fs.readFile(path.join(scratch, 'other', RUN.runId, ART, 'index.html'), 'utf8')).toBe('theirs')
  })

  it('says when there is no working folder for the artefact', async () => {
    await fs.rm(working, { recursive: true })
    expect((await collected())[0].header).toMatchObject({ t: 'refused', code: 'missing' })
  })
})

describe('artefact.place into the working folder', () => {
  it('replaces what was there with exactly the published files', async () => {
    await fs.writeFile(path.join(working, 'stale.txt'), 'old')
    const r = await place({ artefactId: ART, into: { kind: 'working', ...RUN } }, bundle({ 'index.html': 'a', 'css/s.css': 'b' }))
    expect(r).toMatchObject({ ok: true, folder: `${scratch}/s1/run1/${ART}` })
    expect((await fs.readdir(working)).sort()).toEqual(['css', 'index.html'])
  })

  it('removes a link planted where the working folder goes, never what it points at', async () => {
    await fs.rm(working, { recursive: true })
    await fs.mkdir(path.join(root, 'elsewhere'))
    await fs.symlink(path.join(root, 'elsewhere'), working)
    const r = await place({ artefactId: ART, into: { kind: 'working', ...RUN } }, bundle({ 'index.html': 'a' }))
    expect(r.ok).toBe(true)
    expect(await fs.readdir(path.join(root, 'elsewhere'))).toEqual([])
    expect((await fs.lstat(working)).isDirectory()).toBe(true)
  })

  it('a run that has ended has no working folder: its scratch is removed and nothing more is written', async () => {
    await releaseRunScratch(RUN.runId)
    expect(await fs.lstat(path.join(scratch, RUN.sessionId, RUN.runId)).catch(() => null)).toBeNull()
    const r = await place({ artefactId: ART, into: { kind: 'working', ...RUN } }, bundle({ 'index.html': 'a' }))
    expect(r).toMatchObject({ ok: false, code: 'run_not_here' })
  })
})

describe('artefact.place into a folder of the place (artefact_copy, Copy to…; security rule 5) @SC-2250', () => {
  const into = (to: string) => ({ artefactId: ART, into: { kind: 'folder' as const, ownerType: 'project' as const, ownerId: 'p1', to } })

  it('copies the files keeping their names and folders', async () => {
    const r = await place(into('files/designs'), bundle({ 'index.html': 'a', 'images/logo.png': 'b' }))
    expect(r).toEqual({ ok: true, folder: 'files/designs', files: [{ path: 'index.html', as: 'index.html' }, { path: 'images/logo.png', as: 'images/logo.png' }] })
    expect(await fs.readFile(path.join(container, 'files', 'designs', 'images', 'logo.png'), 'utf-8')).toBe('b')
  })

  it('gives a taken name a number, and overwrites nothing', async () => {
    await fs.mkdir(path.join(container, 'files', 'designs'))
    await fs.writeFile(path.join(container, 'files', 'designs', 'index.html'), 'mine')
    const r = await place(into('files/designs'), bundle({ 'index.html': 'theirs' })) as Extract<ArtefactPlaceResult, { ok: true }>
    expect(r.files).toEqual([{ path: 'index.html', as: 'index (2).html' }])
    expect(await fs.readFile(path.join(container, 'files', 'designs', 'index.html'), 'utf-8')).toBe('mine')
  })

  it('refuses a `to` that steps out, is absolute, or leads out through a link, writing nothing', async () => {
    expect(await place(into('../knowledge'), bundle({ 'a.txt': 'x' }))).toMatchObject({ ok: false, code: 'bad_destination' })
    expect(await place(into('/etc'), bundle({ 'a.txt': 'x' }))).toMatchObject({ ok: false, code: 'bad_destination' })
    await fs.symlink(root, path.join(container, 'files', 'out'))
    expect(await place(into('files/out'), bundle({ 'a.txt': 'x' }))).toMatchObject({ ok: false })
    expect(await fs.lstat(path.join(root, 'a.txt')).catch(() => null)).toBeNull()
  })

  it('a link planted at a file\'s name is never written through', async () => {
    await fs.mkdir(path.join(container, 'files', 'd'))
    await fs.symlink(path.join(root, 'secret.txt'), path.join(container, 'files', 'd', 'a.txt'))
    const r = await place(into('files/d'), bundle({ 'a.txt': 'x' })) as Extract<ArtefactPlaceResult, { ok: true }>
    expect(r.files[0].as).toBe('a (2).txt')
    expect(await fs.readFile(path.join(root, 'secret.txt'), 'utf-8')).toBe('secret')
  })
})

describe('artefact.place into a folder of its own (every copy; artefacts spec section 8)', () => {
  const into = (inFolderNamed: string, to = 'files') => ({ artefactId: ART, into: { kind: 'folder' as const, ownerType: 'project' as const, ownerId: 'p1', to, inFolderNamed } })

  it('makes the folder named for the artefact, the files inside keeping their names and subfolders', async () => {
    const r = await place(into('Storefront 2.0 Launch'), bundle({ 'index.html': 'a', 'images/logo.png': 'b' }))
    expect(r).toEqual({ ok: true, folder: 'files/Storefront 2.0 Launch', files: [{ path: 'index.html', as: 'index.html' }, { path: 'images/logo.png', as: 'images/logo.png' }] })
    expect(await fs.readFile(path.join(container, 'files', 'Storefront 2.0 Launch', 'images', 'logo.png'), 'utf-8')).toBe('b')
    expect(await fs.lstat(path.join(container, 'files', 'index.html')).catch(() => null)).toBeNull()
  })

  it('numbers a taken folder name, never merging into it or overwriting', async () => {
    await fs.mkdir(path.join(container, 'files', 'Launch'))
    await fs.writeFile(path.join(container, 'files', 'Launch', 'index.html'), 'mine')
    await fs.writeFile(path.join(container, 'files', 'Launch (2)'), 'a file with the name')
    const r = await place(into('Launch'), bundle({ 'index.html': 'theirs' })) as Extract<ArtefactPlaceResult, { ok: true }>
    expect(r.folder).toBe('files/Launch (3)')
    expect(r.files).toEqual([{ path: 'index.html', as: 'index.html' }])
    expect(await fs.readFile(path.join(container, 'files', 'Launch', 'index.html'), 'utf-8')).toBe('mine')
    expect(await fs.readFile(path.join(container, 'files', 'Launch (2)'), 'utf-8')).toBe('a file with the name')
    const again = await place(into('Launch'), bundle({ 'index.html': 'x' })) as Extract<ArtefactPlaceResult, { ok: true }>
    expect(again.folder).toBe('files/Launch (4)')
  })

  it('never uses a link standing at the folder name, nor writes through it', async () => {
    await fs.symlink(root, path.join(container, 'files', 'Launch'))
    const r = await place(into('Launch'), bundle({ 'a.txt': 'x' })) as Extract<ArtefactPlaceResult, { ok: true }>
    expect(r.folder).toBe('files/Launch (2)')
    expect(await fs.lstat(path.join(root, 'a.txt')).catch(() => null)).toBeNull()
  })

  it('refuses a folder name that is not a plain name, and makes nothing for a refused destination', async () => {
    for (const bad of ['a/b', '..', '']) expect(await place(into(bad), bundle({ 'a.txt': 'x' }))).toMatchObject({ ok: false, code: 'bad_destination' })
    expect(await fs.readdir(path.join(container, 'files'))).toEqual([])
    await fs.mkdir(path.join(container, 'files', 'Launch (1)'))
    // A taken name inside cannot fail the copy (it is numbered); a bad destination fails before anything is made.
    expect(await place(into('Launch', '../knowledge'), bundle({ 'a.txt': 'x' }))).toMatchObject({ ok: false, code: 'bad_destination' })
    expect(await fs.readdir(path.join(container, 'files'))).toEqual(['Launch (1)'])
  })
})

describe('a numbered name @SC-2250', () => {
  it('goes before the extension, or after a name with none', () => {
    expect(numberedName('index.html', 2)).toBe('index (2).html')
    expect(numberedName('README', 3)).toBe('README (3)')
    expect(numberedName('.env', 2)).toBe('.env (2)')
  })
})
