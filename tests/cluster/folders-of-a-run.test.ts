/**
 * A place's folders reach its runs as volumes (ADR-0240, ADR-0241), as Docker's binds do today: the project's folder,
 * the runner's home and scratch to write, and each repository's `main` read-only inside the project's folder. What may
 * become a volume, and where the Site may act, is the cluster's own rule.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { siteRules } from '../../host/src/cluster/siteRules'
import { boundaryManifests } from '../../site/src/agents/cluster/boundary'
import { folderMounts, folderVolumes } from '../../site/src/agents/cluster/volumes'
import { apply, first, kubectl, machines, must, pod, removeNamespaces, run, until } from './harness'
import { refuses, removeSiteRules, without } from './harness/guards'
import { siteEndpoints } from './harness/site'

const [RUNS, OTHERS] = ['agenthix-runs-folders', 'agenthix-runs-others']
const ASKED = 'agenthix-runs-asked'
const ROOT = '/var/lib/agenthix-folders-test'
const ACCOUNT = 'system:serviceaccount:folders-site:site'
const PROJECT = `${ROOT}/projects/p1`
const AT = '/projects/p1'
const FOLDERS = [
  { name: 'place', path: `${PROJECT}/container` },
  { name: 'code', path: `${PROJECT}/code` },
  { name: 'home', path: `${ROOT}/homes/users/u1/p1` },
  { name: 'scratch', path: `${ROOT}/run-scratch/users/u1/p1` },
]
const CONTESTED = { name: 'contested', path: `${ROOT}/projects/p2/container` }
const MOUNTS = [
  { folder: 'code', subPath: 'w1', mountPath: `${AT}/workspaces/w1`, readOnly: !without('read-only-mount') },
  { folder: 'place', mountPath: AT, readOnly: false },
  { folder: 'home', mountPath: '/home/appuser', readOnly: false },
  { folder: 'scratch', mountPath: '/run/scratch', readOnly: false },
]

const runPod = (name: string, namespace = RUNS) => {
  const p = pod({ namespace, name, on: first })
  const { volumes, volumeMounts } = folderMounts(MOUNTS)
  const securityContext = { ...p.spec.securityContext, ...(without('kept-modes') ? { fsGroup: 1001 } : {}) }
  return { ...p, spec: { ...p.spec, securityContext, volumes: [...p.spec.volumes, ...volumes], containers: p.spec.containers.map(c => ({ ...c, volumeMounts: [...c.volumeMounts, ...volumeMounts] })) } }
}
const start = (name: string) => {
  apply([runPod(name)])
  must(kubectl(['-n', RUNS, 'wait', '--for=condition=Ready', `pod/${name}`, '--timeout=90s']), `${name} did not start:\n${kubectl(['-n', RUNS, 'describe', 'pod', name]).out.slice(-1500)}`)
}
const inside = (name: string, script: string) => kubectl(['-n', RUNS, 'exec', name, '--', 'sh', '-c', script])
const onMachine = (script: string) => must(run(first, script), 'Failed on the machine')
/** What the Site's account is told when it asks for something. Nothing is made. */
const siteAsks = (item: object) => kubectl(['--as', ACCOUNT, 'create', '--dry-run=server', '-f', '-'], JSON.stringify(item))

const FILES = `find ${ROOT} -exec stat -c '%u:%g %a %n' {} + | sort`
let before = ''
let othersClaim = ''

/** Another boundary claims a volume of this one's, by name, before this one does. */
async function contest() {
  const [volume, claim] = folderVolumes({ namespace: RUNS, folders: [CONTESTED] }) as [{ spec: { claimRef?: object } }, { metadata: object }]
  if (without('kept-claim')) delete volume.spec.claimRef
  apply([volume])
  apply([{ ...claim, metadata: { ...claim.metadata, namespace: OTHERS } }])
  await new Promise(r => setTimeout(r, 15_000))
  othersClaim = kubectl(['-n', OTHERS, 'get', 'pvc', '-o', 'jsonpath={.items[*].status.phase}']).out
}

beforeAll(async () => {
  onMachine(`rm -rf ${ROOT}; mkdir -p ${FOLDERS.map(f => f.path).join(' ')} ${PROJECT}/container/workspaces/w1 ${PROJECT}/code/w1 ${PROJECT}/knowledge
    echo main > ${PROJECT}/code/w1/file; echo private > ${PROJECT}/container/note; chmod 640 ${PROJECT}/container/note; echo run > ${PROJECT}/container/script; chmod 750 ${PROJECT}/container/script
    chown -R 1001:1001 ${ROOT}`)
  before = onMachine(FILES)
  const boundary = (name: string) => boundaryManifests({ name, site: siteEndpoints('folders-site'), machines: machines.map(m => m.address) })
  // Every right in the cluster: what is refused below is refused by the rules alone.
  apply([{ apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'ClusterRoleBinding', metadata: { name: 'folders-site' }, roleRef: { apiGroup: 'rbac.authorization.k8s.io', kind: 'ClusterRole', name: 'cluster-admin' }, subjects: [{ apiGroup: 'rbac.authorization.k8s.io', kind: 'User', name: ACCOUNT }] }])
  apply([...boundary(RUNS), ...boundary(OTHERS)])
  await contest()
  if (!without('site-rules')) {
    apply(siteRules({ root: ROOT, account: ACCOUNT }))
    await until('the rules to be in force', 60, () => !siteAsks({ apiVersion: 'v1', kind: 'Namespace', metadata: { name: ASKED } }).ok
      && !siteAsks({ apiVersion: 'v1', kind: 'ConfigMap', metadata: { namespace: 'default', name: 'asked' } }).ok && !siteAsks(volumeOf('/')).ok)
  }
  apply(folderVolumes({ namespace: RUNS, folders: FOLDERS }))
  start('one')
})

afterAll(() => {
  removeNamespaces(RUNS, OTHERS)
  kubectl(['delete', 'pv', ...[...FOLDERS, CONTESTED].map(f => `${RUNS}-${f.name}`), '--ignore-not-found', '--timeout=60s'])
  removeSiteRules()
  kubectl(['delete', 'clusterrolebinding', 'folders-site', '--ignore-not-found'])
  run(first, `rm -rf ${ROOT}`)
})

const volumeOf = (path: string, source: object = { local: { path } }) => {
  const [volume] = folderVolumes({ namespace: RUNS, folders: [{ name: 'asked', path }] }) as [{ spec: Record<string, unknown> }]
  const { local: _, ...spec } = volume.spec
  return { ...volume, spec: { ...spec, ...source } }
}

describe("a run's folders", () => {
  refuses('kept-modes', 'starting a pod changes no owner and no mode of what is in them', () => expect(onMachine(FILES)).toBe(before))
  test('it writes the project, its home and its scratch, which the machine then holds as its own user', () => {
    must(inside('one', `echo a > ${AT}/new && echo b > /home/appuser/new && echo c > /run/scratch/new`), 'Not written')
    expect(onMachine(`stat -c '%u %n' ${PROJECT}/container/new ${ROOT}/homes/users/u1/p1/new ${ROOT}/run-scratch/users/u1/p1/new | cut -d' ' -f1 | sort -u`)).toBe('1001')
  })
  test("it reads a repository's main in its place", () => expect(inside('one', `cat ${AT}/workspaces/w1/file`).out).toBe('main'))
  refuses('read-only-mount', 'it cannot write main', () => {
    expect(inside('one', `echo x > ${AT}/workspaces/w1/made`).out).toContain('Read-only file system')
    expect(inside('one', `rm -f ${AT}/workspaces/w1/file`).ok).toBe(false)
  })
  test("what sits beside them in the place's folder is not there", () => {
    expect(inside('one', `ls -d ${AT}/knowledge ${AT}/../knowledge ${AT}/code`).out).toMatch(/^(ls: .*No such file or directory\n){3}/)
  })
  test('a second pod works in the same folders at the same time', () => {
    start('two')
    must(inside('two', `echo from-two > ${AT}/shared`), 'Not written')
    expect(inside('one', `cat ${AT}/shared`).out).toBe('from-two')
  })
  test("a link an agent leaves in main's place leads the next pod to nothing of the machine's", () => {
    onMachine('mkdir -p /srv/outside && echo of-the-machine > /srv/outside/file')
    must(inside('one', `mkdir ${AT}/moved && ln -s /srv/outside ${AT}/moved/w1`), 'Not planted')
    onMachine(`mv ${PROJECT}/container/workspaces ${PROJECT}/container/kept && mv ${PROJECT}/container/moved ${PROJECT}/container/workspaces`)
    apply([runPod('three')])
    kubectl(['-n', RUNS, 'wait', '--for=condition=Ready', 'pod/three', '--timeout=30s'])
    expect(inside('three', `cat ${AT}/workspaces/w1/file /srv/outside/file`).out).not.toContain('of-the-machine')
    expect(onMachine('cat /srv/outside/file; ls /srv/outside; rm -r /srv/outside')).toBe('of-the-machine\nfile')
  })
})

refuses('kept-claim', "another boundary that asks for the project's volume first is not given it", () => expect(othersClaim).toBe('Pending'))

describe("what the cluster refuses the Site", () => {
  const volumes: [string, () => object][] = [
    ["the machine's whole disk", () => volumeOf('/')],
    ["the Site's own root", () => volumeOf(ROOT)],
    ["a place's whole folder, what is protected in it included", () => volumeOf(PROJECT)],
    ["a place's knowledge", () => volumeOf(`${PROJECT}/knowledge`)],
    ['a folder an agent can put a link in', () => volumeOf(`${PROJECT}/container/files`)],
    ['a host path under another name', () => volumeOf('', { hostPath: { path: `${PROJECT}/container` } })],
    ['a network folder', () => volumeOf('', { nfs: { server: '192.0.2.1', path: '/' } })],
  ]
  for (const [what, volume] of volumes) refuses('site-rules', `a volume of ${what}`, () => {
    const answer = siteAsks(volume())
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain("only ever one of a place's own folders")
  })
  refuses('site-rules', "a volume of a place's folder kept for a namespace that isn't its runs'", () => {
    const volume = volumeOf(`${PROJECT}/container`)
    const answer = siteAsks({ ...volume, spec: { ...volume.spec, claimRef: { ...(volume.spec as unknown as { claimRef: object }).claimRef, namespace: 'agenthix-admission' } } })
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain("in a namespace of the Site's runs")
  })
  // Kubernetes refuses this one itself, before it asks the rules.
  test('a volume whose path climbs out', () => expect(siteAsks(volumeOf(`${ROOT}/projects/../../../../etc/container`)).ok).toBe(false))
  const namespace = (labels: Record<string, string>) => ({ apiVersion: 'v1', kind: 'Namespace', metadata: { name: ASKED, labels } })
  const RESTRICTED = { 'pod-security.kubernetes.io/enforce': 'restricted' }
  const namespaces: [string, Record<string, string>][] = [
    ['with no labels', {}],
    ['held to no level', { 'agenthix.io/kind': 'runs' }],
    ['held to a weaker level', { 'agenthix.io/kind': 'runs', 'pod-security.kubernetes.io/enforce': 'baseline' }],
    ["held to an old version's level", { 'agenthix.io/kind': 'runs', ...RESTRICTED, 'pod-security.kubernetes.io/enforce-version': 'v1.20' }],
    ['of a kind we do not have', { 'agenthix.io/kind': 'other', ...RESTRICTED }],
  ]
  for (const [what, labels] of namespaces) refuses('site-rules', `a namespace ${what}`, () => {
    const answer = siteAsks(namespace(labels))
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain('ValidatingAdmissionPolicy')
  })
  refuses('site-rules', "a namespace named as if it were not the Site's", () => {
    const item = namespace({ 'agenthix.io/kind': 'runs', ...RESTRICTED })
    expect(siteAsks({ ...item, metadata: { ...item.metadata, name: 'agenthix-admission-2' } }).out).toContain('ValidatingAdmissionPolicy')
  })
  refuses('site-rules', "a privileged pod in Kubernetes' own namespace", () => {
    const p = pod({ namespace: 'kube-system', name: 'asked', on: first })
    const answer = siteAsks({ ...p, spec: { ...p.spec, containers: p.spec.containers.map(c => ({ ...c, securityContext: { privileged: true } })) } })
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain("only in its runs' and Computers' namespaces")
  })
  refuses('site-rules', "taking a label off a namespace of its own, or changing Kubernetes'", () => {
    for (const [name, change] of [[RUNS, 'pod-security.kubernetes.io/enforce-'], ['kube-system', 'agenthix.io/kind=runs']]) {
      expect(kubectl(['--as', ACCOUNT, 'label', '--dry-run=server', 'namespace', name!, change!]).ok, name).toBe(false)
    }
  })
  test('and it is not refused what it needs', () => {
    for (const item of [namespace({ 'agenthix.io/kind': 'runs', ...RESTRICTED }), volumeOf(`${PROJECT}/container`), { ...runPod('asked') }]) {
      const answer = siteAsks(item)
      expect(answer.ok, answer.out).toBe(true)
    }
    expect(kubectl(['--as', ACCOUNT, '-n', RUNS, 'exec', 'one', '--', 'true']).ok).toBe(true)
    expect(kubectl(['--as', ACCOUNT, 'delete', '--dry-run=server', 'pv', `${RUNS}-scratch`]).ok).toBe(true)
  })
})

test('removing a boundary leaves its files', () => {
  removeNamespaces(RUNS)
  expect(onMachine(`cat ${PROJECT}/code/w1/file ${PROJECT}/container/note`)).toBe('main\nprivate')
})
