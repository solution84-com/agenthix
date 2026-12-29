/**
 * A run on a machine other than the Site's first works on the place's folders there (ADR-0242): the first machine serves
 * single ones, each while a run uses it. The files server and the mount are the host service's own.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { homeFolder, SERVED_DONE, SERVED_LIST, servedList, type ServedFolder } from '@agenthix/core'
import { mountFirst, mountHome, unmountHome } from '../../host/src/cluster/files'
import { FILES_NAMESPACE, filesManifests, filesName } from '../../host/src/cluster/filesPod'
import { boundaryManifests } from '../../site/src/agents/cluster/boundary'
import { folderMounts, folderVolumes } from '../../site/src/agents/cluster/volumes'
import { apply, first, hostOf, kubectl, machines, must, pod, reaches, removeNamespaces, run, second, until } from './harness'
import { policies, refuses, without } from './harness/guards'
import { HOST_IMAGE, loadHostImage } from './harness/hostImage'
import { siteEndpoints } from './harness/site'

const RUNS = 'agenthix-runs-away'
const ROOT = '/var/lib/agenthix-away-test'
const FOLDERS = [
  { name: 'place', path: `${ROOT}/projects/p1/container` },
  { name: 'home', path: `${ROOT}/homes/projects/p1` },
  { name: 'code', path: `${ROOT}/projects/p1/code` },
]
const onFirst = (script: string) => must(run(first, script), 'Failed on the first machine')
const onSecond = (script: string) => run(second, script).out

let to = ''
/** With that guard left out, the list names a folder no run there uses. */
const serve = async (used: string[]) => {
  const folders = without('served-list') ? [...used, 'projects/p2/container'] : used
  const text = servedList(folders.map((folder): ServedFolder => ({ folder, to })))
  const list = must(run(first, `cat > ${ROOT}/run/list && cd ${ROOT} && mv run/list ${SERVED_LIST} && sha256sum ${SERVED_LIST} | cut -d' ' -f1`, text), 'No list').trim()
  const from = Date.now()
  await until('the list to be served', 60, () => run(first, `cat ${ROOT}/${SERVED_DONE}`).out.includes(list))
  return Date.now() - from
}
const inside = (script: string) => kubectl(['-n', RUNS, 'exec', 'away', '--', 'sh', '-c', script])

beforeAll(async () => {
  loadHostImage()
  onFirst(`rm -rf ${ROOT}; mkdir -p ${ROOT}/run ${ROOT}/projects/p1/container/workspaces/w1 ${ROOT}/projects/p2/container ${ROOT}/projects/p1/knowledge ${ROOT}/projects/p1/code/w1 ${ROOT}/homes/projects/p1 ${ROOT}/homes/projects/p2
    echo of-p1 > ${ROOT}/projects/p1/container/note; echo main > ${ROOT}/projects/p1/code/w1/file; echo of-p2 > ${ROOT}/projects/p2/container/note; ln -s ${ROOT}/projects/p2/container ${ROOT}/projects/p1/container/planted
    chown -R 1001:1001 ${ROOT}; chmod 700 ${ROOT} ${ROOT}/projects/*/container ${ROOT}/homes/projects/*; modprobe nfsd`)
  to = must(kubectl(['get', 'node', second.name, '-o', 'jsonpath={.spec.podCIDR}']), 'No addresses').replace(/\/\d+$/, '')
  apply(policies(filesManifests({ image: HOST_IMAGE, machine: first.name, root: ROOT, clients: [to], machines: machines.map(m => m.name), whole: '10.42.250.0' })))
  must(kubectl(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(first.name)}`, '--timeout=120s']), 'The files server did not start')
  await serve(['projects/p1/container', 'projects/p1/code', 'homes/projects/p1'])
  await mountFirst(hostOf(second), ROOT)

  apply(policies(boundaryManifests({ name: RUNS, site: siteEndpoints('away-site'), machines: machines.map(m => m.address) })))
  apply(folderVolumes({ namespace: RUNS, folders: FOLDERS }))
  const p = pod({ namespace: RUNS, name: 'away', on: second })
  const { volumes, volumeMounts } = folderMounts([
    { folder: 'place', mountPath: '/projects/p1', readOnly: false },
    { folder: 'code', subPath: 'w1', mountPath: '/projects/p1/workspaces/w1', readOnly: true },
    { folder: 'home', mountPath: '/home/appuser', readOnly: false },
  ])
  apply([{ ...p, spec: { ...p.spec, volumes: [...p.spec.volumes, ...volumes], containers: p.spec.containers.map(c => ({ ...c, volumeMounts: [...c.volumeMounts, ...volumeMounts] })) } }])
  must(kubectl(['-n', RUNS, 'wait', '--for=condition=Ready', 'pod/away', '--timeout=90s']), `It did not start:\n${kubectl(['-n', RUNS, 'describe', 'pod', 'away']).out.slice(-1500)}`)
})
afterAll(async () => {
  removeNamespaces(RUNS)
  kubectl(['delete', 'pv', ...FOLDERS.map(f => `${RUNS}-${f.name}`), '--ignore-not-found', '--timeout=60s'])
  await unmountHome(hostOf(second), ROOT)
  removeNamespaces(FILES_NAMESPACE)
  run(first, `rm -rf ${ROOT}`)
})

describe('a run on another machine @SC-2625', () => {
  test("works on the place's files and in its runner's home, as the containers' own user", () => {
    expect(must(inside('cat /projects/p1/note; echo work > /projects/p1/made; echo kept > /home/appuser/session'), 'Not read or written')).toBe('of-p1')
    expect(onFirst(`stat -c '%u:%g' ${ROOT}/homes/projects/p1/session ${ROOT}/projects/p1/container/made; cat ${ROOT}/homes/projects/p1/session ${ROOT}/projects/p1/container/made`)).toBe('1001:1001\n1001:1001\nkept\nwork')
  })
  test('writes files that every program on their own machine finds at once', () => {
    must(inside('mkdir /projects/p1/many && cd /projects/p1/many && for i in $(seq 100); do echo sought > $i; done'), 'Not written')
    // Neither waits for a file that another machine has on loan.
    expect(onFirst(`cd ${ROOT}/projects/p1/container/many && grep -r sought . 2>&1 | grep -c sought; tar -cf /dev/shm/many.tar . && tar -tf /dev/shm/many.tar | wc -l; rm /dev/shm/many.tar`)).toBe('100\n101')
  })
  test("reads the place's repositories and does not change them, even where its own machine would let it", () => {
    expect(must(inside('cat /projects/p1/workspaces/w1/file'), 'Not read')).toBe('main')
    expect(inside('echo changed > /projects/p1/workspaces/w1/file').ok).toBe(false)
    const asRoot = run(second, `echo changed > ${ROOT}/projects/p1/code/w1/file`)
    expect(asRoot.ok, asRoot.out).toBe(false)
    expect(onFirst(`cat ${ROOT}/projects/p1/code/w1/file`)).toBe('main')
  })
  test("finds nothing of another project's by a link", () => {
    const answer = inside('cat /projects/p1/planted/note')
    expect(answer.ok, answer.out).toBe(false)
  })
  test("is not given the whole of a machine's folder, which only the Site's first is", () => {
    // The server has it here for a machine that is not this one.
    expect(onSecond(`ls -A ${ROOT}/.whole`)).not.toContain('projects')
  })
  refuses('network-policy', 'does not reach the files server itself', () => {
    const address = must(kubectl(['-n', FILES_NAMESPACE, 'get', 'pod', '-l', 'app=files', '-o', 'jsonpath={.items[0].status.podIP}']), 'No address')
    expect(reaches({ namespace: RUNS, name: 'away' }, { host: address, port: 2049 })).toBe(false)
  })
})

describe('the other machine itself @SC-2625', () => {
  refuses('served-list', 'finds the folders a run uses, and none beside them', () => {
    expect(onSecond(`ls ${ROOT}/projects; ls ${ROOT}/projects/p1`)).toBe('p1\ncode\ncontainer')
    expect(onSecond(`cat ${ROOT}/projects/p2/container/note`)).toContain('No such file')
  })
  test('is given a further folder while it is mounted, and loses it when the run is over', async () => {
    const taken = await serve(['projects/p1/container', 'projects/p1/code', 'homes/projects/p1', 'homes/projects/p2'])
    console.log(`Served after ${taken} ms`)
    must(run(second, `touch ${ROOT}/homes/projects/p2/x`), 'Not given')
    await serve(['projects/p1/container', 'projects/p1/code', 'homes/projects/p1'])
    const after = run(second, `cat ${ROOT}/homes/projects/p2/x; echo more > ${ROOT}/homes/projects/p2/y`)
    expect(after.ok, after.out).toBe(false)
    expect(onFirst(`ls ${ROOT}/homes/projects/p2`)).toBe('x')
  })
  test("goes on after the files server is started again", async () => {
    must(kubectl(['-n', FILES_NAMESPACE, 'delete', 'pod', '-l', 'app=files', '--timeout=60s']), 'Not deleted')
    must(kubectl(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(first.name)}`, '--timeout=120s']), 'It did not start again')
    const from = Date.now()
    await until('the run to write again', 90, () => inside('echo again > /home/appuser/session').ok)
    console.log(`Written ${Date.now() - from} ms after it was ready again`)
    expect(onFirst(`cat ${ROOT}/homes/projects/p1/session`)).toBe('again')
  }, 240_000)
})

describe('a machine after the first, as the home of a project @SC-2625', () => {
  const HOME = homeFolder(ROOT, first.name, second.name)
  const IN = 'agenthix-runs-home'
  const PLACE = { name: 'place', path: `${HOME}/projects/p3/container` }
  beforeAll(async () => {
    onSecondMust(`rm -rf ${HOME}; mkdir -p ${HOME}/run ${HOME}/projects/p3/container; echo of-p3 > ${HOME}/projects/p3/container/note; chown -R 1001:1001 ${HOME}; chmod 700 ${HOME}; modprobe nfsd`)
    const from = must(kubectl(['get', 'node', first.name, '-o', 'jsonpath={.spec.podCIDR}']), 'No addresses').replace(/\/\d+$/, '')
    apply(filesManifests({ image: HOST_IMAGE, machine: second.name, root: HOME, clients: [from], machines: machines.map(m => m.name), whole: from }))
    must(kubectl(['-n', FILES_NAMESPACE, 'rollout', 'status', `deployment/${filesName(second.name)}`, '--timeout=120s']), 'Its files server did not start')
    await mountHome(hostOf(first), ROOT, first.name, second.name, true)
    apply(boundaryManifests({ name: IN, site: siteEndpoints('away-site'), machines: machines.map(m => m.address) }))
    apply(folderVolumes({ namespace: IN, folders: [PLACE] }))
    const { volumes, volumeMounts } = folderMounts([{ folder: 'place', mountPath: '/projects/p3', readOnly: false }])
    for (const [name, on] of [['at-home', second], ['on-the-first', first]] as const) {
      const p = pod({ namespace: IN, name, on })
      apply([{ ...p, spec: { ...p.spec, volumes: [...p.spec.volumes, ...volumes], containers: p.spec.containers.map(c => ({ ...c, volumeMounts: [...c.volumeMounts, ...volumeMounts] })) } }])
      must(kubectl(['-n', IN, 'wait', '--for=condition=Ready', `pod/${name}`, '--timeout=90s']), `${name} did not start`)
    }
  }, 240_000)
  afterAll(async () => {
    removeNamespaces(IN)
    kubectl(['delete', 'pv', `${IN}-place`, '--ignore-not-found', '--timeout=60s'])
    await unmountHome(hostOf(first), HOME)
    run(second, `rm -rf ${HOME}`)
    run(first, `rmdir ${ROOT}-homes`)
  })
  const onSecondMust = (script: string) => must(run(second, script), 'Failed on the second machine')
  const asSite = (script: string) => must(run(first, `setpriv --reuid=1001 --regid=1001 --clear-groups sh -c "${script}"`), 'Failed as the Site')

  test('its folder is all there for the Site on the first, at the path it has at home', () => {
    asSite(`mkdir -p ${HOME}/projects/p4/knowledge && echo page > ${HOME}/projects/p4/knowledge/a.md`)
    expect(onSecondMust(`stat -c '%u:%g' ${HOME}/projects/p4/knowledge/a.md; cat ${HOME}/projects/p4/knowledge/a.md`)).toBe('1001:1001\npage')
  })
  test('its runs work on its files at home and on the first, by the one volume', () => {
    const at = (name: string, script: string) => must(kubectl(['-n', IN, 'exec', name, '--', 'sh', '-c', script]), `Failed in ${name}`)
    at('at-home', 'cat /projects/p3/note && echo home > /projects/p3/by-home')
    expect(at('on-the-first', 'cat /projects/p3/note /projects/p3/by-home && echo away > /projects/p3/by-first')).toBe('of-p3\nhome')
    expect(onSecondMust(`cat ${HOME}/projects/p3/container/by-first`)).toBe('away')
  })
  test('nothing is written on the first in its place while it is not mounted', async () => {
    await unmountHome(hostOf(first), HOME)
    const said = run(first, `mkdir -p ${HOME}; setpriv --reuid=1001 --regid=1001 --clear-groups touch ${HOME}/lost`)
    expect(said.ok, said.out).toBe(false)
    await mountHome(hostOf(first), ROOT, first.name, second.name, true)
    expect(asSite(`cat ${HOME}/projects/p3/container/note`)).toBe('of-p3')
  })
})
