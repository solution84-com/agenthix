/**
 * The hourly backups' store with the restic of the host service's image, on a real Docker (`npm run test:container`;
 * name the image with HOST_IMAGE). Every other test of them uses a stand-in, which this holds to the truth.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { guarded, guardedDocker, testNamespace } from '../../../__tests__/containerGuard'
import { DockerStreams, dockerCli, dockerStream } from '../../../docker/docker'
import { dockerBackupIO, type BackupIO } from '../../io'
import { ADDED } from '../readBack'
import { HourlyKeyRefused, Repository } from '../repository'

const IMAGE = process.env.HOST_IMAGE || 'imgtest/host:dev'
const NS = testNamespace('hourly')
const HELPER = `${NS}-helper`
const docker = guardedDocker(NS)

let tmp: string
let io: BackupIO
let store: Repository
const at = (...p: string[]) => path.join(tmp, ...p)
// On a volume: restic can't open files in a folder that Docker Desktop shares from a Mac.
const SITE = { volume: `${NS}-site` }
const files = (what: Record<string, string>) => {
  const script = Object.entries(what).map(([name, text]) => `mkdir -p /v/${path.dirname(name)} && printf %s '${text}' > /v/${name}`).join(' && ')
  docker('run', '--rm', '-v', `${SITE.volume}:/v`, '--entrypoint', 'sh', IMAGE, '-c', script)
}
const take = (tags: string[]) => store.folders(
  [{ source: SITE, at: '/files', readOnly: true }], ['/files/projects/p1'], { tags, leaveOut: ['/files/projects/p1/run'] })
const text = async (bytes: AsyncIterable<Buffer>) => {
  const parts: Buffer[] = []
  for await (const b of bytes) parts.push(b)
  return Buffer.concat(parts).toString('utf8')
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'host-hourly-'))
  docker('run', '-d', '--name', HELPER, '--entrypoint', 'sleep', IMAGE, '3600')
  io = dockerBackupIO(new DockerStreams(guarded(NS, dockerCli), guarded(NS, dockerStream), HELPER))
  docker('volume', 'create', SITE.volume)
  fs.mkdirSync(at('store'))
  for (const key of ['key', 'other', 'third']) fs.writeFileSync(at(key), `${key}-`.repeat(8))
  store = new Repository(io, { folder: at('store'), key: at('key') }, 'box-1')
  files({ 'projects/p1/code/a.txt': 'one', 'projects/p1/run/socket': 'never', 'projects/p2/b.txt': 'other' })
}, 120_000)

afterAll(() => {
  docker('rm', '-f', HELPER)
  docker('volume', 'rm', '-f', SITE.volume)
  // restic's own files are root's on Linux.
  docker('run', '--rm', '-v', `${tmp}:/t`, '--entrypoint', 'sh', IMAGE, '-c', 'rm -rf /t/*')
  fs.rmSync(tmp, { recursive: true, force: true })
})

describe('the hourly backups\' store, with restic itself @SC-2629', () => {
  let first: string

  it('is made once, and takes what it is given and nothing else', async () => {
    await store.ready()
    await store.ready()
    first = (await take(['about=x', 'whole'])).snapshot
    expect(await store.snapshots()).toMatchObject([{ id: first, tags: ['about=x', 'whole'], paths: ['/files/projects/p1'] }])
  }, 120_000)

  it('says what a folder takes, and brings it back into an empty one', async () => {
    expect(await store.sizeOf(first, '/files', ['/projects/p1'])).toBe(3)
    fs.mkdirSync(at('back'))
    await store.restore(first, '/files', ['/projects/p1'], at('back'))
    expect(fs.readFileSync(at('back/projects/p1/code/a.txt'), 'utf8')).toBe('one')
    expect(fs.existsSync(at('back/projects/p1/run'))).toBe(false)
  }, 120_000)

  it('keeps a stream, and gives it back, and a folder as a tar', async () => {
    const { snapshot } = await store.stream('site.sql', [Buffer.from('select '), Buffer.from('1')] as never, ['dump'])
    expect(await text(store.file(snapshot, 'site.sql'))).toBe('select 1')
    expect(await text(store.tar(first, '/files/projects/p1'))).toMatch(/code\/a\.txt[\s\S]*one/)
  }, 120_000)

  it('is opened by one other key at a time, and by nothing else', async () => {
    const by = (key: string) => new Repository(io, { folder: at('store'), key: at(key) }, null).snapshots()
    await expect(by('other')).rejects.toBeInstanceOf(HourlyKeyRefused)
    await store.setOtherKey(at('other'))
    expect(await by('other')).toHaveLength(2)
    await store.setOtherKey(at('third'))
    expect(await by('third')).toHaveLength(2)
    await expect(by('other')).rejects.toBeInstanceOf(HourlyKeyRefused)
    expect(await store.snapshots()).toHaveLength(2)
  }, 240_000)

  it('backs up each project alone in one container, and says of each what became of it', async () => {
    docker('run', '--rm', '-v', `${SITE.volume}:/v`, '--entrypoint', 'sh', IMAGE, '-c', "mkdir -p '/v/homes/users/ann b/p1' /v/projects/p3 && echo x > '/v/homes/users/ann b/p1/h' && echo y > /v/projects/p3/f")
    const folder = docker('volume', 'inspect', '--format', '{{.Mountpoint}}', SITE.volume).trim()
    const ask = () => store.projects(folder, [
      { id: 'p1', folders: ['projects/p1', 'homes/users/ann b/p1'] }, { id: 'none', folders: ['projects/none'] }, { id: 'p3', folders: ['projects/p3'] }])
    const [one, none, three] = [...(await ask()).values()]
    expect([one, none, three]).toEqual([{ snapshot: expect.stringMatching(/^[0-9a-f]{64}$/), unread: [] }, { error: expect.any(String) }, { snapshot: expect.any(String), unread: [] }])
    const { snapshot } = one as { snapshot: string }
    expect((await store.snapshots()).find(s => s.id === snapshot)).toMatchObject({ tags: ['project=p1'], paths: expect.arrayContaining(['/files/projects/p1', '/files/homes/users/ann b/p1']) })
    await ask()
    await store.forget([snapshot])
    expect((await store.snapshots()).map(s => s.id)).not.toContain(snapshot)
    await store.withoutMissing()
  }, 240_000)

  it('names each of its files by what is in it, so one that is not what was written is found and removed', async () => {
    const readBack = () => docker('run', '--rm', '-v', `${at('store')}:/s`, '--entrypoint', 'sh', IMAGE, '-ec', ADDED, 'agenthix', '/s', 'began').trim().split('\n').filter(Boolean)
    docker('run', '--rm', '-v', `${at('store')}:/s`, '--entrypoint', 'sh', IMAGE, '-c', 'touch -t 200001010000 /s/began')
    const ids = (await store.snapshots()).map(s => `whole ${s.id}`)
    expect(readBack().sort()).toEqual(ids.sort())
    const wrong = `data/ff/${'f'.repeat(64)}`
    docker('run', '--rm', '-v', `${at('store')}:/s`, '--entrypoint', 'sh', IMAGE, '-c', `echo x > /s/${wrong}`)
    expect(readBack()).toContain(`other ${wrong}`)
    expect(readBack().sort()).toEqual(ids.sort())
  }, 120_000)

  it('says why, when the folder is not there', async () => {
    await expect(store.folders([{ source: SITE, at: '/files', readOnly: true }], ['/files/none'], { tags: [] })).rejects.toThrow(/./)
  }, 60_000)
})
