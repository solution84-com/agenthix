/**
 * Storage security rule 12: hq's relay, as the compose set starts it, is given the folders of hq's storage it serves,
 * each read-only, and nothing else of hq's storage. What the relay can read is worked out from its mounts alone, so a
 * mount added, widened or made writable fails here.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { UPLOAD_PATH_PATTERNS, isUploadPath } from '@agenthix/core'
import { namesFor } from '../../state/namespace'
import type { InstallSecrets } from '../../state/secrets'
import type { Installation } from '../../state/installation'
import { hqProject } from '../projects'
import { chooseSubnets } from '../subnets'
import { RELAY_UPLOAD_FOLDERS } from '../relayStorage'

const secrets: InstallSecrets = {
  hqDbPassword: 'hqdb', jwtSecret: 'jwt', hqMasterKey: 'hqkey', pairingSecret: 'p'.repeat(64),
  siteDbPassword: 'sitedb', siteMasterKey: 'sitekey', consolePairingSecret: 'm'.repeat(64), relaySecret: 'r'.repeat(64),
}
const inst: Installation = { namespace: 'agenthix', ports: { hq: 7800, console: 7801 }, agentRange: '10.213.16.0/20', recordedAt: '2026-10-24T00:00:00.000Z' }
const names = namesFor('agenthix')
const project = (version = '0.2.0') =>
  hqProject(names, { address: 'https://hq.acme.example', bind: '127.0.0.1', trustedProxies: 2, version }, secrets, 'hq-box', chooseSubnets(names, [], []), inst)

type Mount = { type: string; source: string; target: string; read_only?: boolean; volume?: { subpath?: string } }

/** A path in the container the relay can read, given its mounts: the path in hq's storage it is, or null. */
function storagePathAt(mounts: Mount[], containerPath: string): string | null {
  for (const m of mounts) {
    if (m.source !== 'storage' || !m.volume?.subpath) continue
    if (containerPath === m.target || containerPath.startsWith(`${m.target}/`)) return m.volume.subpath + containerPath.slice(m.target.length)
  }
  return null
}

/** Every path of hq's storage the relay can read, by its mounts: a storage path is visible when a mount holds it. */
const visible = (mounts: Mount[], storagePath: string) =>
  mounts.some(m => m.source === 'storage' && m.volume?.subpath !== undefined && (storagePath === m.volume.subpath || storagePath.startsWith(`${m.volume.subpath}/`)))

// One upload path of each pattern, and where hq keeps it (relay/src/uploads/uploadFolder.ts: task attachments under tasks/).
const UPLOAD_SAMPLES: Array<[string, string]> = [
  ['/files/task/t1/u1/report.pdf', 'tasks/t1/u1/report.pdf'],
  ['/agents/a1/images/avatar.webp', 'agents/a1/images/avatar.webp'],
  ['/people/p1/images/me.png', 'people/p1/images/me.png'],
  ['/org/images/logo.webp', 'org/images/logo.webp'],
  ['/teams/t1/images/cover.jpg', 'teams/t1/images/cover.jpg'],
]

// What else hq keeps in its storage (hq/src/server/hqStoragePaths.ts and its other writers), which the relay never serves.
const NOT_SERVED = [
  'logs/hq.log', 'models/embedding/model.onnx', 'cache/voice-previews/list.json', 'org/skills/review/SKILL.md',
  'org/other.json', 'stray.txt',
]

describe("what of hq's storage hq's relay is given (storage security rule 12)", () => {
  const relay = () => project().services.relay! as unknown as { volumes: Mount[]; environment: Record<string, string> }

  it('mounts only folders of the volume, each read-only, never the volume itself nor anything else', () => {
    const mounts = relay().volumes
    expect(mounts.length).toBe(RELAY_UPLOAD_FOLDERS.length + 1)
    for (const m of mounts) {
      expect(m).toMatchObject({ type: 'volume', source: 'storage', read_only: true })
      expect(m.volume?.subpath).toMatch(/^[a-z]+(\/[a-z]+)?$/)
    }
  })

  it('can read every upload the upload patterns name, at the path it asks for, and one sample stands for each pattern', () => {
    for (const pattern of UPLOAD_PATH_PATTERNS) expect(UPLOAD_SAMPLES.some(([p]) => pattern.test(p)), String(pattern)).toBe(true)
    const { volumes, environment } = relay()
    for (const [uploadPath, kept] of UPLOAD_SAMPLES) {
      expect(isUploadPath(uploadPath)).toBe(true)
      expect(storagePathAt(volumes, `${environment.HQ_UPLOADS_ROOT}/${kept}`)).toBe(kept)
    }
  })

  it('can read a conversation file only through its own root, which no upload path can name', () => {
    const { volumes, environment } = relay()
    expect(environment.HQ_CONVERSATIONS_ROOT).toBe('/hq-conversations')
    expect(storagePathAt(volumes, '/hq-conversations/c1/attachments/a1/x')).toBe('conversations/c1/attachments/a1/x')
    expect(environment.HQ_CONVERSATIONS_ROOT.startsWith(`${environment.HQ_UPLOADS_ROOT}/`)).toBe(false)
    expect(storagePathAt(volumes, `${environment.HQ_UPLOADS_ROOT}/conversations/c1/attachments/a1/x`)).toBeNull()
  })

  it("cannot read any other file of hq's storage", () => {
    const mounts = relay().volumes
    for (const p of NOT_SERVED) expect(visible(mounts, p), p).toBe(false)
    expect(visible(mounts, '')).toBe(false)
  })

  it('waits for the one-shot that makes each folder it is given, which runs as hq-server does, with nothing else', () => {
    const p = project()
    const folders = p.services['hq-storage-folders']!
    const relayMounts = relay().volumes.map(m => m.volume!.subpath!)
    expect(folders.entrypoint.slice(0, 2)).toEqual(['mkdir', '-p'])
    expect(folders.entrypoint.slice(2).sort()).toEqual(relayMounts.map(f => `/hq-storage/${f}`).sort())
    expect(folders.image).toBe(p.services['hq-server'].image)
    expect(folders).not.toHaveProperty('user')
    expect(folders).toMatchObject({ network_mode: 'none', read_only: true, cap_drop: ['ALL'], restart: 'no', pull_policy: 'never' })
    expect(folders).not.toHaveProperty('networks')
    expect(folders).not.toHaveProperty('ports')
    expect(JSON.stringify(folders)).not.toContain(secrets.relaySecret)
    expect(JSON.stringify(folders)).not.toContain(secrets.hqMasterKey)
  })

  it('has no one-shot for a version without a relay', () => {
    expect(project('0.1.0-alpha.3').services).not.toHaveProperty('hq-storage-folders')
  })

  it('is given the same folders, at the same places, by hq/compose.yml', () => {
    const text = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../hq/compose.yml'), 'utf8')
    const block = text.slice(text.indexOf('\n  relay:\n'), text.indexOf('\n  hq-web:\n'))
    const lines = [...block.matchAll(/^ {6}- (.+)$/gm)].map(m => m[1])
    const mounts = lines.map(l => {
      const m = /^\{ type: volume, source: hq_storage, target: (\S+), read_only: true, volume: \{ subpath: (\S+) \} \}$/.exec(l)
      expect(m, l).not.toBeNull()
      return { target: m![1], subpath: m![2] }
    })
    expect(mounts).toEqual(relay().volumes.map(v => ({ target: v.target, subpath: v.volume!.subpath })))
    expect(block).toMatch(/HQ_CONVERSATIONS_ROOT: \/hq-conversations\n/)
    expect(block).toMatch(/hq-storage-folders:\n {8}condition: service_completed_successfully/)
    const oneShot = text.slice(text.indexOf('\n  hq-storage-folders:\n'), text.indexOf('\n  relay:\n'))
    for (const f of relay().volumes.map(v => v.volume!.subpath!)) expect(oneShot).toContain(`"/hq-storage/${f}"`)
  })
})
