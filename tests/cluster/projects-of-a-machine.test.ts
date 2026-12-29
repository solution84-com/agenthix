/**
 * The Site as it is released, on two machines (ADR-0242), with the host service's own objects: a new project is kept on
 * the machine with the most room, everything hq asks of its files is answered there, and a machine that loses its power
 * holds up its own projects and no other. A project's home moves to another machine and back while files are written, and
 * stays whole when its new machine loses its power on the way. hq is a stand-in, and so is the host service that is asked
 * for a move's backups.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { DISK_ANNOTATION, homeFolder } from '@agenthix/core'
import { mountHome, unmountHome } from '../../host/src/cluster/files'
import { FILES_NAMESPACE, filesManifests, filesName } from '../../host/src/cluster/filesPod'
import { Kubectl } from '../../host/src/cluster/kubectl'
import { readyToLeave, stays } from '../../host/src/cluster/leaving'
import { homeName, type SiteFile } from '../../host/src/cluster/sitePods'
import { SiteProject } from '../../host/src/cluster/siteProject'
import { composeJson, siteProject } from '../../host/src/compose/projects'
import { namesFor } from '../../host/src/state/namespace'
import type { InstallSecrets } from '../../host/src/state/secrets'
import { apply, first, hostOf, kubectl, machines, must, powerCut, powerOn, removeNamespaces, run, second, until } from './harness'
import { removeSiteRules } from './harness/guards'
import { HOST_IMAGE, loadAgentImage, loadHostImage, loadSiteImage, OWN_AGENT_IMAGE, SITE_IMAGE } from './harness/hostImage'
import { answerMoveBackups, type MoveBackups } from './harness/moveBackups'
import { standInHq, type StandIn } from './harness/standInSite'

const BASE = '/var/lib/agenthix-homes-test'
const ROOT = `${BASE}/site/data`
const HOME = homeFolder(ROOT, first.name, second.name)
const HQ = 'homes-hq'
const HQ_ADDRESS = '10.43.0.98'
const GiB = 1024 ** 3
const names = namesFor('agenthix')

type Written = { project: string; name: string; sha: string; at: number; ms: number; error?: string }

let hq: StandIn
let site: SiteProject
const onFirst = (script: string) => must(run(first, script), 'Failed on the first machine')
const onSecond = (script: string) => must(run(second, script), 'Failed on the second machine')
const place = (ownerId: string) => ({ ownerType: 'project', ownerId })
const ask = <T = unknown>(method: string, params: unknown) => hq.ask<{ answer: T }>({ do: 'ask', method, params }).answer
const seed = (project: string, relPath: string, content: string) => ask('location.seedFiles', { loc: place(project), files: [{ relPath, content, ifAbsent: true }] })
const filesOf = (project: string) => JSON.stringify(ask('location.listFiles', { loc: place(project) }))
const answers = (work: () => unknown) => () => { try { work(); return true } catch { return false } }
const written = (stop = false) => hq.ask<{ written: Written[]; now: number }>({ do: 'written', stop })
const mounted = () => mountHome(hostOf(first), ROOT, first.name, second.name, true)
const said = () => ['site', homeName(second.name)].map(d => `${d}:\n${kubectl(['-n', names.siteProject, 'logs', `deployment/${d}`, '--tail=60']).out}`).join('\n')
const phases = () => must(kubectl(['get', 'pv', '-o', 'jsonpath={range .items[*]}{.metadata.name} {.status.phase}{"\\n"}{end}']), 'Not read').split('\n').filter(l => l.startsWith(names.siteProject)).map(l => l.split(' ')[1])
const room = (machine: { name: string }, freeBytes: number) => must(kubectl(['annotate', 'node', machine.name, '--overwrite', `${DISK_ANNOTATION}=${JSON.stringify({ freeBytes, totalBytes: 100 * GiB })}`]), 'Not marked')

function projectFile(): string {
  const secrets = { siteDbPassword: 'p'.repeat(32), siteMasterKey: Buffer.alloc(32, 7).toString('base64') } as InstallSecrets
  const digest = `sha256:${'a'.repeat(64)}`
  const settings = { name: 'box', version: '0.3.0', images: { 'site-server': `ghcr.io/x/site@${digest}`, agent: `ghcr.io/x/agent@${digest}`, executor: `ghcr.io/x/executor@${digest}` } }
  const subnets = { [names.siteNetwork]: '10.214.1.0/24' }
  const file = siteProject(names, settings, secrets, { state: BASE }, { hqUrl: `http://${names.container('hq-web')}:8080`, credential: 'c'.repeat(64), onHqLinkNetwork: false }, subnets, {
    namespace: 'agenthix', ports: { hq: 7800, console: null }, agentRange: '10.213.0.0/20', recordedAt: 'then', cluster: { machine: first.name, address: first.address },
  }) as unknown as SiteFile
  file['x-cluster'].hosts = [{ name: names.container('hq-web'), address: HQ_ADDRESS }]
  const { site: own } = file.services
  own.image = SITE_IMAGE
  own.environment.AGENT_IMAGE = OWN_AGENT_IMAGE
  delete own.environment.EXECUTOR_IMAGE
  const at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'homes-test-')), 'compose.json')
  fs.writeFileSync(at, composeJson(file))
  return at
}

beforeAll(async () => {
  loadHostImage()
  loadAgentImage()
  loadSiteImage()
  onFirst(`rm -rf ${BASE}; install -d -m 0700 -o 1001 -g 1001 ${BASE} ${ROOT} ${ROOT}/run ${ROOT}/projects ${ROOT}/projects/near ${BASE}/figures ${BASE}/hq; chmod 755 ${BASE} ${BASE}/site; modprobe nfsd`)
  onSecond(`rm -rf ${HOME}; mkdir -p ${path.posix.dirname(HOME)}; install -d -m 0700 -o 1001 -g 1001 ${HOME} ${HOME}/run; modprobe nfsd`)
  const from = must(kubectl(['get', 'node', first.name, '-o', 'jsonpath={.spec.podCIDR}']), 'No addresses').replace(/\/\d+$/, '')
  apply(filesManifests({ image: HOST_IMAGE, machine: second.name, root: HOME, clients: [from], machines: machines.map(m => m.name), whole: from }))
  must(kubectl(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(second.name)}`, '--timeout=120s']), 'The files server did not start')
  room(first, 40 * GiB)
  room(second, 80 * GiB)
  hq = await standInHq({ namespace: HQ, root: `${BASE}/hq`, address: HQ_ADDRESS })
  const file = projectFile()
  site = new SiteProject(new Kubectl(hostOf(first)), file, () => Promise.resolve(`${BASE}/figures`), () => [second.name])
  // As an earlier removal of the Site leaves them when it was cut off: the volumes, their namespaces gone.
  await site.create(file)
  await until('its volumes to be claimed', 60, () => phases().every(p => p === 'Bound'))
  removeNamespaces(names.siteProject, `${names.siteProject}-db`)
  await until('its volumes to be left', 60, () => phases().every(p => p === 'Released'))
  try {
    await site.startOnly(file, ['site-db', 'site'])
    await until('the Site to call hq', 60, () => hq.ask<{ connected: boolean }>({ do: 'connected' }).connected)
  } catch (err) {
    throw new Error(`${err instanceof Error ? err.message : String(err)}\n${kubectl(['get', 'pods', '-A', '-o', 'wide']).out}\n${kubectl(['get', 'events', '-A', '--field-selector', 'type=Warning']).out}\n${kubectl(['get', 'pv']).out}\n${said()}`)
  }
  // Only now, so the process that waits for these files started before they were mounted.
  await mounted()
  await until("the other machine's process", 90, () => kubectl(['-n', names.siteProject, 'rollout', 'status', `deployment/${homeName(second.name)}`, '--timeout=5s']).ok)
    .catch((err: Error) => { throw new Error(`${err.message}\n${said()}`) })
})
afterAll(async () => {
  console.log(said())
  removeNamespaces(names.siteProject, `${names.siteProject}-db`, HQ)
  const volumes = kubectl(['get', 'pv', '-o', 'jsonpath={range .items[*]}{.metadata.name} {.spec.local.path}{"\\n"}{end}']).out.split('\n').filter(l => l.includes(BASE)).map(l => l.split(' ')[0]!)
  if (volumes.length) kubectl(['delete', 'pv', ...volumes, '--ignore-not-found', '--timeout=60s'])
  removeSiteRules()
  // A test that failed as it was leaving would keep every later file off it.
  await stays(new Kubectl(hostOf(first)), second.name)
  kubectl(['delete', 'clusterrolebinding,clusterrole', 'agenthix-site', '--ignore-not-found'])
  await unmountHome(hostOf(first), HOME)
  removeNamespaces(FILES_NAMESPACE)
  run(first, `rm -rf ${BASE}`)
  run(second, `rm -rf ${BASE}`)
})

test('a new project is kept on the machine with the most room, and one that has files stays where they are @SC-2637', () => {
  seed('far', 'note.txt', 'of-far')
  seed('near', 'note.txt', 'of-near')
  expect(onSecond(`find ${HOME}/projects -name note.txt -printf '%u ' -exec cat {} +`)).toMatch(/of-far$/)
  expect(onFirst(`find ${ROOT}/projects -name note.txt -exec cat {} +`)).toBe('of-near')
  expect(onFirst(`cat ${ROOT}/run/homes.json`)).toContain(second.name)
  expect(filesOf('far')).toContain('note.txt')
  expect(filesOf('near')).toContain('note.txt')
})

describe('a machine that loses its power while files are written @SC-2637', () => {
  let cut: { from: number; back: number; all: Written[] }
  beforeAll(async () => {
    hq.ask({ do: 'write', projects: ['near', 'far'] })
    await until('files of both projects', 60, () => ['near', 'far'].every(p => written().written.filter(w => w.project === p).length > 20))
    const from = written().now
    powerCut(second)
    await new Promise(r => setTimeout(r, 45_000))
    const back = written().now
    powerOn(second)
    await until('files of its project again', 240, () => written().written.some(w => w.project === 'far' && !w.error && w.at > back))
      .catch((err: Error) => { throw new Error(`${err.message}\n${JSON.stringify(written().written.filter(w => w.project === 'far').slice(-3))}\n${said()}`) })
    await new Promise(r => setTimeout(r, 5_000))
    cut = { from, back, all: written(true).written }
    const far = cut.all.filter(w => w.project === 'far')
    const near = cut.all.filter(w => w.project === 'near' && w.at > from && w.at < back)
    console.log([
      `While it was off, the other project had ${near.length} files written, the slowest in ${Math.max(...near.map(w => w.ms))} ms (before: ${Math.max(...cut.all.filter(w => w.project === 'near' && w.at < from).map(w => w.ms))} ms).`,
      `Its own project's: ${far.filter(w => !w.error).length} written, ${far.filter(w => w.error).length} refused, the longest wait ${Math.max(...far.map(w => w.ms))} ms.`,
      ...new Set(far.map(w => w.error).filter(Boolean)),
    ].join('\n'))
  }, 600_000)

  test("holds up no other project's files", () => {
    const near = cut.all.filter(w => w.project === 'near')
    expect(near.filter(w => w.error)).toEqual([])
    expect(near.filter(w => w.at > cut.from && w.at < cut.back && w.ms > 2_000)).toEqual([])
  })
  test('has what is asked of its own answered within seconds, in words a person can use', () => {
    const refused = cut.all.filter(w => w.project === 'far' && w.error)
    expect(refused.length).toBeGreaterThan(5)
    expect(refused.filter(w => w.ms > 15_000)).toEqual([])
    expect(refused.filter(w => !/can't be reached|stopped answering|can't be read/.test(w.error!)).map(w => w.error)).toEqual([])
  })
  test('has every file it was said to have, whole', () => {
    const kept = cut.all.filter(w => w.project === 'far' && !w.error)
    const there = onSecond(`cd ${HOME}/projects/far && find . -type f -name 'far-*' -exec sha256sum {} +`)
    expect(kept.filter(w => !there.includes(`${w.sha}  `) || !there.includes(w.name)).map(w => w.name)).toEqual([])
    expect(filesOf('far')).toContain('note.txt')
  })
})

test("the Site's process for a machine is started again by itself, and calls it again after a stop @SC-2637", async () => {
  must(kubectl(['-n', names.siteProject, 'delete', 'pod', '-l', 'agenthix.io/part=site', '--wait=true', '--timeout=90s']), 'Not stopped')
  await until('both to answer', 120, answers(() => { filesOf('near'); filesOf('far') })).catch((err: Error) => { throw new Error(`${err.message}\n${said()}`) })
  must(kubectl(['-n', names.siteProject, 'delete', 'pod', '-l', 'agenthix.io/part=site-home', '--wait=false']), 'Not stopped')
  expect(filesOf('near')).toContain('note.txt')
  await until('it to answer', 120, answers(() => filesOf('far'))).catch((err: Error) => { throw new Error(`${err.message}\n${said()}`) })
}, 300_000)

test("finds the other machine's files after the first one lost its power, once they are mounted @SC-2637", async () => {
  powerCut(first)
  powerOn(first)
  await until('the cluster to be back', 240, () => /\sReady\s/.test(kubectl(['get', 'node', second.name]).out))
  await until("the first machine's own", 240, answers(() => filesOf('near'))).catch((err: Error) => { throw new Error(`${err.message}\n${said()}`) })
  expect(() => seed('far', 'too-early.txt', 'x')).toThrow(/can't be reached/)
  await until('the mount', 60, () => run(first, 'true').ok)
  await mounted()
  await until('it to answer', 120, answers(() => filesOf('far'))).catch((err: Error) => { throw new Error(`${err.message}\n${said()}`) })
  expect(filesOf('far')).not.toContain('too-early')
}, 900_000)

const homes = () => onFirst(`cat ${ROOT}/run/homes.json`)
/** What makes a copy hard: a link, a folder closed to writing, a file that runs, and a person's own folder. */
const ODD = `cd "$1" && (cd projects/far && readlink odd/link && stat -c '%a' odd/closed odd/closed/x odd/run.sh && cat odd/closed/x) && cat homes/users/ann/far/login`
const odd = (machine: typeof first, root: string) => must(run(machine, ODD.replace('$1', root)), 'Not there')
/** Every file the Site said it has, as it was written. */
const lost = (on: (script: string) => string, root: string, all: Written[]) => {
  const there = new Set(on(`cd ${root}/projects/far && find . -type f -name 'far-*' -exec sha256sum {} +`).split('\n').map(l => l.split('  ').map((x, i) => (i ? path.posix.basename(x) : x)).join(' ')))
  return all.filter(w => w.project === 'far' && !w.error && !there.has(`${w.sha} ${w.name}`)).map(w => w.name)
}
const told = (what: string, all: Written[]) => {
  const far = all.filter(w => w.project === 'far')
  console.log(`${what}: ${far.filter(w => !w.error).length} files written meanwhile, ${far.filter(w => w.error).length} refused, the longest wait ${Math.max(...far.map(w => w.ms))} ms.`)
  // What is asked while the project is locked waits ten seconds, then is refused in these words.
  return far.map(w => w.error).filter(e => e && !/This project is locked since .* while its files move to another machine/.test(e))
}
const explained = (work: Promise<void>) => work.catch((err: Error) => { throw new Error(`${err.message}\n${homes()}\n${said()}`) })

describe("a project's home moves while its files are written @SC-2637", () => {
  const kubectlHere = () => new Kubectl(hostOf(first))
  let backups: MoveBackups
  afterAll(() => backups.stop())
  beforeAll(() => {
    backups = answerMoveBackups(ROOT)
    onSecond(`cd ${HOME} && mkdir -p projects/far/odd/closed homes/users/ann/far && ln -s closed/x projects/far/odd/link && echo kept > projects/far/odd/closed/x && echo of-ann > homes/users/ann/far/login
      echo true > projects/far/odd/run.sh && chown -Rh 1001:1001 projects/far/odd homes && chmod 755 projects/far/odd/run.sh && chmod 600 projects/far/odd/closed/x && chmod 555 projects/far/odd/closed`)
  })

  test('off a machine that is to leave, which it may once nothing is kept there', async () => {
    const before = odd(second, HOME)
    hq.ask({ do: 'write', projects: ['far'] })
    const leave = () => readyToLeave(kubectlHere(), second.name, ROOT, new Date())
    expect(await leave()).toMatchObject({ leaving: { projects: 1 } })
    const from = Date.now()
    await explained(until('its projects to leave', 420, async () => 'endsWithIt' in await leave()))
    console.log(`Its project had left after ${Math.round((Date.now() - from) / 1000)} s`)
    await new Promise(r => setTimeout(r, 2_000))
    const all = written(true).written
    expect(told('Off the machine that leaves', all)).toEqual([])
    expect(lost(onFirst, ROOT, all)).toEqual([])
    expect(odd(first, ROOT)).toBe(before)
    expect(filesOf('far')).toContain('note.txt')
    expect(backups.asked.map(a => [a.project, a.from, a.when])).toEqual([['far', second.name, 'ahead'], ['far', second.name, 'locked']])
    // Of the last two machines, the one that leaves keeps what the project left there. One that stays is cleared once the project is backed up again.
    expect(onSecond(`ls ${HOME}/projects ${HOME}/run/left 2>/dev/null || true`)).toContain('far')
    await stays(kubectlHere(), second.name)
    await until('nothing to be left there', 240, () => onSecond(`ls ${HOME}/projects ${HOME}/homes/users/ann ${HOME}/run/left 2>/dev/null | grep -v : || true`) === '')
    expect(backups.asked.at(-1)).toMatchObject({ project: 'far', to: first.name, when: 'arrived' })
  }, 600_000)

  test('stays whole where it was when its new machine loses its power part way', async () => {
    onFirst(`head -c 3000000000 /dev/urandom > ${ROOT}/projects/far/large.bin && chown 1001:1001 ${ROOT}/projects/far/large.bin`)
    hq.ask({ do: 'write', projects: ['far'] })
    room(first, 5 * GiB)
    await explained(until('it to be on its way', 180, () => homes().includes(second.name) && Number(run(second, `du -sm ${HOME}/run/arriving | cut -f1`).out) > 50))
    powerCut(second)
    try {
      await explained(until('it to be given up', 120, () => !homes().includes(second.name)))
    } finally {
      powerOn(second)
    }
    const all = written(true).written
    expect(told('When it was given up', all)).toEqual([])
    expect(lost(onFirst, ROOT, all)).toEqual([])
    await until('the machine to be back', 240, () => /\sReady\s/.test(kubectl(['get', 'node', second.name]).out))
  }, 900_000)

  test('off a machine whose disk is nearly full, to the one with space', async () => {
    const before = odd(first, ROOT)
    // A project whose move failed is left alone for hours, which a Site that starts again doesn't know.
    must(kubectl(['-n', names.siteProject, 'delete', 'pod', '-l', 'agenthix.io/part=site', '--wait=true', '--timeout=90s']), 'Not stopped')
    await explained(until('the Site to answer', 120, answers(() => filesOf('far'))))
    hq.ask({ do: 'write', projects: ['far'] })
    await explained(until('it to be moved', 420, () => homes().includes(second.name) && !run(first, `ls ${ROOT}/projects`).out.includes('far')))
    await new Promise(r => setTimeout(r, 2_000))
    const all = written(true).written
    expect(told('To the machine with space', all)).toEqual([])
    expect(lost(onSecond, HOME, all)).toEqual([])
    expect(odd(second, HOME)).toBe(before)
    expect(onSecond(`stat -c %s ${HOME}/projects/far/large.bin`)).toBe('3000000000')
    expect(filesOf('near')).toContain('note.txt')
    room(first, 40 * GiB)
  }, 900_000)
})

test('a deleted project leaves nothing, and its machine may be taken out @SC-2637', () => {
  ask('location.remove', { loc: place('far'), wholeOwner: true })
  expect(onSecond(`ls ${HOME}/projects`)).toBe('')
  expect(onFirst(`cat ${ROOT}/run/homes.json`)).not.toContain(second.name)
})
