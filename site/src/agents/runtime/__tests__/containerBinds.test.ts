/**
 * Every bind an agent's container is started with (storage spec section 8, security rules 1, 2 and 10; adr-0199): one
 * storage bind, the place's `container/`, plus each repository's `main` read-only, the runner's harness home, run
 * staging, the run's scratch folder (the one stated exception, for artefacts' working copies; none for a role that
 * only reads) and the OpenCode configuration. Never the place's folder, never its `knowledge/` or `code/` except a `main`
 * over its workspace, and the same binds whatever is added inside `container/`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildContainerRunCommand } from '../containerRunArgs'
import { codeWorkspaceMounts } from '../codeWorkspaceMounts'
import { resolveAccessibleLocations, resolveBoundaryMount } from '../locationResolver'
import { harnessHomeFor, runStagingFor } from '../harnessHomes'
import { openCodeConfigSourceDir } from '../openCodeConfigMounts'
import { RUN_SCRATCH_CONTAINER_DIR, runScratchFor } from '../../../server/artefacts/runScratch'
import type { AgentMounts, ContainerKey } from '../containerTypes'
import { getCodeDir, getKnowledgeDir, placeContainerDir, placeDir } from '../../../server/storage/paths'

let root: string
const saved = process.env.SITE_ROOT
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'binds-')))
  process.env.SITE_ROOT = root
})
afterEach(() => {
  if (saved === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = saved
  fs.rmSync(root, { recursive: true, force: true })
})

const owner = { ownerType: 'project' as const, ownerId: 'p1' }
const keyOf = (mode: 'rw' | 'ro'): ContainerKey => ({ scope: 'storage', ...owner, mode, runner: { kind: 'project', projectId: 'p1' } })

async function bindsFor(mode: 'rw' | 'ro', workspaces: { id: string; name: string }[]) {
  const boundary = resolveBoundaryMount(owner, root)
  const mounts: AgentMounts = {
    boundary,
    folders: resolveAccessibleLocations(owner, root, workspaces),
    locationMode: mode,
    readOnly: await codeWorkspaceMounts(boundary, owner, workspaces),
  }
  const { args } = buildContainerRunCommand(keyOf(mode), { handle: 'a', runtime: 'opencode', sessionId: 's', credential: null }, 'c', mounts, 'net')
  return args.flatMap((a, i) => (args[i - 1] === '-v' ? [a] : []))
    .map(b => { const [source, target, opt] = b.split(':'); return { source, target, opt } })
}

describe("an agent's container binds @SC-2271", () => {
  beforeEach(() => {
    fs.mkdirSync(path.join(getCodeDir({ ...owner, workspaceId: 'w-code' }), '.git'), { recursive: true })
    fs.mkdirSync(path.join(getKnowledgeDir('project', 'p1'), 'pages'), { recursive: true })
  })

  it("have one storage bind, the place's container/, at the place's usual path, never the place's folder", async () => {
    const binds = await bindsFor('rw', [{ id: 'w-plain', name: 'plain' }, { id: 'w-code', name: 'code' }])
    const storage = binds.filter(b => b.source.startsWith(placeDir('project', 'p1')))
    expect(storage.filter(b => b.opt !== 'ro')).toEqual([{ source: placeContainerDir('project', 'p1'), target: '/projects/p1', opt: 'rw' }])
    expect(binds.some(b => b.source === placeDir('project', 'p1'))).toBe(false)
  })

  it("give nothing of knowledge/ or code/ but each main, read-only, over its workspace", async () => {
    const binds = await bindsFor('rw', [{ id: 'w-plain', name: 'plain' }, { id: 'w-code', name: 'code' }])
    const knowledge = getKnowledgeDir('project', 'p1')
    expect(binds.some(b => b.source === knowledge || b.source.startsWith(knowledge + path.sep))).toBe(false)
    const code = path.dirname(getCodeDir({ ...owner, workspaceId: 'x' }))
    const fromCode = binds.filter(b => b.source === code || b.source.startsWith(code + path.sep))
    expect(fromCode).toEqual([{ source: getCodeDir({ ...owner, workspaceId: 'w-code' }), target: '/projects/p1/workspaces/w-code', opt: 'ro' }])
  })

  it("give nothing else but the harness home, run staging, the run's scratch folder and the OpenCode configuration", async () => {
    const binds = await bindsFor('rw', [{ id: 'w-code', name: 'code' }])
    const allowed = new Set([
      placeContainerDir('project', 'p1'), getCodeDir({ ...owner, workspaceId: 'w-code' }),
      harnessHomeFor(keyOf('rw')), runStagingFor(keyOf('rw')), runScratchFor(keyOf('rw')), openCodeConfigSourceDir(),
    ])
    for (const b of binds) expect(allowed.has(b.source), `${b.source} is bound`).toBe(true)
  })

  it("have one scratch bind, the runner's own scratch root at /run/scratch, outside the place's folder", async () => {
    const binds = await bindsFor('rw', [{ id: 'w-code', name: 'code' }])
    const scratch = binds.filter(b => b.target === RUN_SCRATCH_CONTAINER_DIR)
    expect(scratch).toEqual([{ source: runScratchFor(keyOf('rw')), target: RUN_SCRATCH_CONTAINER_DIR, opt: 'rw' }])
    expect(scratch[0].source.startsWith(path.join(root, 'run-scratch') + path.sep)).toBe(true)
    expect(scratch[0].source.startsWith(placeDir('project', 'p1'))).toBe(false)
  })

  it('have no scratch bind for a run whose role only reads: nothing in the container is writable to it (security rule 10) @SC-2273', async () => {
    const binds = await bindsFor('ro', [{ id: 'w-code', name: 'code' }])
    expect(binds.filter(b => b.target === RUN_SCRATCH_CONTAINER_DIR || b.source.startsWith(path.join(root, 'run-scratch')))).toEqual([])
    expect(binds.filter(b => b.opt !== 'ro').map(b => b.target)).toEqual(['/home/appuser'])
  })

  it('are the same whatever is added inside container/: a task, a member folder or a workspace', async () => {
    const before = await bindsFor('rw', [{ id: 'w-code', name: 'code' }])
    for (const rel of ['tasks/t1', 'members/u1', 'workspaces/w-new']) {
      fs.mkdirSync(path.join(placeContainerDir('project', 'p1'), rel), { recursive: true })
    }
    expect(await bindsFor('rw', [{ id: 'w-code', name: 'code' }, { id: 'w-new', name: 'new' }])).toEqual(before)
  })

  it('bind container/ read-only for a run whose role only reads', async () => {
    const binds = await bindsFor('ro', [])
    expect(binds.find(b => b.source === placeContainerDir('project', 'p1'))?.opt).toBe('ro')
  })
})
