/**
 * A run on a branch while its project's home machine has no room (ADR-0242), by the Site's own code: it goes to the
 * other machine and works on the project's own files there, and nothing of its work is lost when the Site, that machine or
 * home itself stops.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { SERVED_LIST } from '@agenthix/core'
import { markDisk } from '../../host/src/cluster/diskMark'
import { mountFirst, unmountHome } from '../../host/src/cluster/files'
import { FILES_NAMESPACE, filesManifests, filesName } from '../../host/src/cluster/filesPod'
import { apply, fillProcessor, first, hostOf, kubectl, machines, must, powerCut, powerOn, removeNamespaces, run, second, until } from './harness'
import { removeSiteRules } from './harness/guards'
import { HOST_IMAGE, loadAgentImage, loadHostImage } from './harness/hostImage'
import { standInSite, type StandIn } from './harness/standInSite'

const SITE = 'overflow-site'
const FULL = 'overflow-full'
const ROOT = '/var/lib/agenthix-overflow-test'
const CODE = `${ROOT}/projects/p1/code/w1`
const copyId = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`
const branchOf = (id: string) => `add-login-page-${id.slice(0, 4)}`
const homeOf = (id: string) => `${ROOT}/projects/p1/container/clones/${id}`

type Started = { machine: string; name: string; folder: string; waited: boolean[]; startedMs: number }
type Copy = { id: string; backPending: boolean }

let site: StandIn
const onFirst = (script: string) => must(run(first, script), 'Failed on the first machine')
const git = (repo: string, args: string) => onFirst(`git -c safe.directory='*' -C ${repo} ${args}`)
const inRun = (id: string, script: string) => site.ask<string>({ do: 'sh', run: id, script })
const inContainer = (name: string, script: string) => site.ask<string>({ do: 'shIn', name, script })
const copy = (id: string) => site.ask<{ copies: Copy[] }>({ do: 'state' }).copies.find(c => c.id === id)!
const commit = (run: string, folder: string, file: string) =>
  inRun(run, `cd ${folder} && echo ${file} > ${file} && git add ${file} && git -c user.name=K -c user.email=k@example.com commit -qm 'add ${file}' && git rev-parse HEAD`)
const start = (id: string, copy: string | undefined, user = 'u1') => site.ask<Started>({ do: 'start', run: id, copyId: copy, user })

beforeAll(async () => {
  loadHostImage()
  loadAgentImage()
  onFirst(`rm -rf ${ROOT}; mkdir -p ${ROOT}/run ${ROOT}/projects/p1/container/workspaces/w1 ${ROOT}/projects/p2/container
    echo hello > ${ROOT}/projects/p1/container/workspaces/w1/README.md; echo of-p1 > ${ROOT}/projects/p1/container/note; echo of-p2 > ${ROOT}/projects/p2/container/note
    chown -R 1001:1001 ${ROOT}; chmod 700 ${ROOT}; modprobe nfsd`)
  const to = must(kubectl(['get', 'node', second.name, '-o', 'jsonpath={.spec.podCIDR}']), 'No addresses').replace(/\/\d+$/, '')
  apply(filesManifests({ image: HOST_IMAGE, machine: first.name, root: ROOT, clients: [to], machines: machines.map(m => m.name) }))
  must(kubectl(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(first.name)}`, '--timeout=120s']), 'The files server did not start')
  await mountFirst(hostOf(second), ROOT)
  await markDisk(hostOf(second), second.name, '/', true)
  site = await standInSite({ namespace: SITE, root: ROOT })
  site.ask({ do: 'boot' })
  for (const n of [1, 2, 3, 4]) site.ask({ do: 'branch', copyId: copyId(n) })
})
afterAll(async () => {
  try { site.ask({ do: 'boot' }) } catch { /* it never started */ }
  removeNamespaces(SITE, FULL)
  const ours = kubectl(['get', 'namespace', '-l', 'agenthix.io/kind=runs', '-o', 'jsonpath={.items[*].metadata.name}']).out.split(' ').filter(Boolean)
  if (ours.length) removeNamespaces(...ours)
  const volumes = kubectl(['get', 'pv', '-o', 'jsonpath={range .items[*]}{.metadata.name} {.spec.local.path}{"\\n"}{end}']).out.split('\n').filter(l => l.includes(ROOT)).map(l => l.split(' ')[0]!)
  if (volumes.length) kubectl(['delete', 'pv', ...volumes, '--ignore-not-found', '--timeout=60s'])
  removeSiteRules()
  kubectl(['delete', 'clusterrolebinding,clusterrole', 'agenthix-site', '--ignore-not-found'])
  await unmountHome(hostOf(second), ROOT)
  removeNamespaces(FILES_NAMESPACE)
  run(first, `rm -rf ${ROOT}`)
})

const served = () => onFirst(`cat ${ROOT}/${SERVED_LIST}`)
const end = (id: string) => site.ask<{ endedMs: number }>({ do: 'end', run: id })
/** As its idle container goes: its machine is then served nothing, unless another container there needs it. */
const remove = (name: string) => site.ask({ do: 'remove', name })
const ready = (machine: string) => /\sReady\s/.test(kubectl(['get', 'node', machine]).out)

let atHome = ''
test('a run stays home while its machine has room @SC-2633', () => {
  const at = start('r0', copyId(1))
  console.log(`At home: started after ${at.startedMs} ms`)
  expect(at).toMatchObject({ machine: first.name, waited: [] })
  atHome = at.name
  site.ask({ do: 'end', run: 'r0' })
  expect(served()).not.toContain('projects')
}, 120_000)

describe('with its home machine full', () => {
  const fill = () => {
    kubectl(['-n', FULL, 'delete', 'pod', 'full', '--ignore-not-found', '--wait=true'])
    fillProcessor(FULL)
  }
  beforeAll(fill)

  test("goes to the other machine and works on the project's own files @SC-2633", async () => {
    const id = copyId(1)
    const at = start('r1', id, 'u2')
    console.log(`On another machine: started after ${at.startedMs} ms`)
    expect(at).toMatchObject({ machine: second.name, waited: [true, false] })
    expect(inRun('r1', `cat /projects/p1/note; cat ${at.folder}/README.md; echo x > /projects/p1/made; echo x > /projects/p1/workspaces/w1/no 2>/dev/null || echo refused; echo kept > ~/session; ls /projects`)).toBe('of-p1\nhello\nrefused\np1')
    expect(onFirst(`cat ${ROOT}/homes/users/u2/p1/session ${ROOT}/projects/p1/container/made`)).toBe('kept\nx')

    const made = commit('r1', at.folder, 'login.html')
    await until('its branch to be back', 60, () => git(CODE, `rev-parse ${branchOf(id)}`) === made)
    inRun('r1', `cd ${at.folder} && echo half > half.txt`)
    expect(onFirst(`cat ${homeOf(id)}/half.txt`)).toBe('half')
    console.log(`Its work was committed and back ${end('r1').endedMs} ms after its end`)
    expect(git(CODE, `log -2 --format=%s ${branchOf(id)}`)).toBe('Work in progress\nadd login.html')
    expect(inContainer(at.name, `git -C ${at.folder} status --porcelain`)).toBe('')
    expect(copy(id)).toMatchObject({ backPending: false })

    expect(served()).toContain('projects/p1/container')
    remove(at.name)
    expect(served()).not.toContain('projects')
    expect(run(second, `cat ${ROOT}/projects/p1/container/note`).ok).toBe(false)
  }, 240_000)

  test('takes other runs of the same branch along, and refuses one whose container is elsewhere @SC-2633', () => {
    const id = copyId(2)
    const at = start('r2', id, 'u2')
    const joins = start('r3', id, 'u3')
    expect(joins).toMatchObject({ machine: second.name, waited: [] })
    expect(joins.name).not.toBe(at.name)
    // Its container is up at home since the first test.
    expect(() => start('r4', id, 'u1')).toThrow(/on another machine of this Site/)
    commit('r2', at.folder, 'one.txt')
    const last = commit('r3', joins.folder, 'two.txt')
    end('r2')
    end('r3')
    expect(git(CODE, `rev-parse ${branchOf(id)}`)).toBe(last)
    remove(joins.name)
    // Idle at home, it would make room there for a later run that waits.
    remove(atHome)
    fill()
    expect(inContainer(at.name, 'cat /projects/p1/note')).toBe('of-p1')
    remove(at.name)
  }, 240_000)

  test("works on no branch as well, with a database in its runner's home @SC-2633", () => {
    const at = start('r5', undefined, 'u4')
    expect(at.machine).toBe(second.name)
    const sql = `const d = new (require('node:sqlite').DatabaseSync)(process.env.HOME + '/x.db'); d.exec('pragma journal_mode=wal; create table if not exists t(n)'); d.exec('insert into t values (1)'); console.log(d.prepare('select count(*) n from t').get().n)`
    expect([1, 2].map(() => inRun('r5', `node -e "${sql}" 2>/dev/null`))).toEqual(['1', '2'])
    end('r5')
    remove(at.name)
  }, 240_000)

  test('goes on over a stop of the Site, which has its work @SC-2635', async () => {
    const id = copyId(3)
    const at = start('r6', id, 'u2')
    const made = commit('r6', at.folder, 'before-stop.txt')
    inRun('r6', `cd ${at.folder} && (while sleep 0.2; do date +%s%N >> going.txt || echo failed >> /tmp/failed; done) >/dev/null 2>&1 &`)
    await site.restart()
    expect(copy(id).backPending).toBe(true)
    site.ask({ do: 'boot' })
    expect(git(CODE, `rev-parse ${branchOf(id)}`)).toBe(made)
    expect(inContainer(at.name, 'cat /tmp/failed 2>/dev/null || echo none')).toBe('none')
    const lines = () => Number(onFirst(`wc -l < ${homeOf(id)}/going.txt`))
    const before = lines()
    await until('it to write on', 20, () => lines() > before)
    // The next turn starts the container again, and has what the last one wrote.
    const next = start('r7', id, 'u2')
    expect(inRun('r7', `cat ${next.folder}/before-stop.txt; wc -l < ${next.folder}/going.txt`)).toMatch(/^before-stop.txt\n\d+$/)
    end('r7')
    remove(at.name)
  }, 300_000)

  test('loses nothing it had written when its machine loses its power, and starts again at home @SC-2635', async () => {
    const id = copyId(4)
    const at = start('r8', id, 'u2')
    const made = commit('r8', at.folder, 'before-cut.txt')
    inRun('r8', `cd ${at.folder} && echo half > half.txt && sync half.txt && touch .git/index.lock`)
    site.ask({ do: 'hold', run: 'r8' })
    powerCut(second)
    try {
      type Held = { ended: string; endedMs: number; lost: boolean }
      let how: Held | null = null
      await until('the run to be told', 150, () => !!(how = site.ask<{ how: Held | null }>({ do: 'held', run: 'r8' }).how))
      console.log(`Its open command ended ${how!.endedMs} ms after it began, about as long after the power cut`)
      expect(how).toMatchObject({ ended: expect.stringMatching(/^The connection to the command was lost/), lost: true })
      expect(served()).not.toContain('projects')
      console.log(`Its work was committed and back ${end('r8').endedMs} ms after its end`)
      expect(git(CODE, `log -2 --format=%s ${branchOf(id)}`)).toBe('Work in progress\nadd before-cut.txt')
      expect(git(CODE, `rev-parse ${branchOf(id)}~`)).toBe(made)

      must(kubectl(['-n', FULL, 'delete', 'pod', 'full', '--wait=true']), 'Not removed')
      await until('the machine to be missed', 120, () => !ready(second.name))
      const again = start('r9', id, 'u2')
      expect(again).toMatchObject({ machine: first.name, waited: [] })
      commit('r9', again.folder, 'after-cut.txt')
      end('r9')
      expect(served()).not.toContain('projects')
      remove(again.name)
    } finally {
      // Left off, it would keep every test after this one waiting.
      powerOn(second)
    }
    await until('the machine to be back', 180, () => ready(second.name))
    await mountFirst(hostOf(second), ROOT)
    expect(git(CODE, `rev-list --count --objects ${branchOf(id)} >/dev/null && echo whole`)).toBe('whole')
  }, 900_000)

  test('loses no commit when home itself loses its power @SC-2635', async () => {
    fill()
    const id = copyId(1)
    const at = start('r10', id, 'u2')
    expect(at.machine, kubectl(['get', 'pods', '-A', '-o', 'wide']).out).toBe(second.name)
    const made = commit('r10', at.folder, 'before-home-stopped.txt')
    powerCut(first)
    powerOn(first)
    await until('the cluster to be back', 240, () => ready(first.name) && ready(second.name))
    await until('the files server', 120, () => kubectl(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(first.name)}`, '--timeout=5s']).ok)
    await site.restart()
    site.ask({ do: 'boot' })
    expect(git(CODE, `rev-parse ${branchOf(id)}`)).toBe(made)
    const next = start('r11', id, 'u2')
    expect(next.name).toBe(at.name)
    commit('r11', next.folder, 'after-home-stopped.txt')
    end('r11')
    expect(git(CODE, `rev-list --count --objects ${branchOf(id)} >/dev/null && echo whole`)).toBe('whole')
    remove(at.name)
  }, 900_000)
})
