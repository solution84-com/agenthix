/**
 * I2: a boundary's pods are hardened (ADR-0241). Its namespace enforces Kubernetes' restricted level, so a pod that
 * asks for more is never made, whoever asks.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { boundaryManifests } from '../../site/src/agents/cluster/boundary'
import { apply, create, first, kubectl, machines, pod, removeNamespaces, startPods } from './harness'
import { refuses, without } from './harness/guards'
import { siteEndpoints } from './harness/site'

const NAMESPACE = 'i2-runs'

beforeAll(() => {
  apply(boundaryManifests({ name: NAMESPACE, site: siteEndpoints('i2-site'), machines: machines.map(m => m.address) }))
  if (without('pod-security')) kubectl(['label', 'namespace', NAMESPACE, 'pod-security.kubernetes.io/enforce-'])
})
afterAll(() => removeNamespaces(NAMESPACE))

type Pod = ReturnType<typeof pod>
const asking = (name: string, change: (p: any) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any -- each case changes another part of the pod
  const p: Pod = pod({ namespace: NAMESPACE, name, on: first })
  change(p)
  return create(p)
}

describe('a pod hardened as ours are', () => {
  test('is made and runs, as a person without privilege on a read-only root', () => {
    startPods([{ namespace: NAMESPACE, name: 'ours', on: first }])
    const inside = kubectl(['-n', NAMESPACE, 'exec', 'ours', '--', 'sh', '-c', 'id -u; grep CapEff /proc/self/status; touch /x 2>&1; ls /var/run/secrets 2>&1'])
    expect(inside.out).toMatch(/^1001\n/)
    expect(inside.out).toMatch(/CapEff:\s+0+\n/)
    expect(inside.out).toContain('Read-only file system')
    expect(inside.out).toContain('/var/run/secrets: No such file or directory')
  })
})

describe('a pod that asks for more is refused', () => {
  const cases: [string, (p: any) => void][] = [ // eslint-disable-line @typescript-eslint/no-explicit-any -- as above
    ['privilege', p => { p.spec.containers[0].securityContext = { privileged: true } }],
    ['an added capability', p => { p.spec.containers[0].securityContext.capabilities.add = ['NET_ADMIN'] }],
    ["the machine's network", p => { p.spec.hostNetwork = true }],
    ["the machine's processes", p => { p.spec.hostPID = true }],
    ["the machine's shared memory", p => { p.spec.hostIPC = true }],
    ['a folder of the machine', p => { p.spec.volumes.push({ name: 'machine', hostPath: { path: '/' } }) }],
    ["a port of the machine's", p => { p.spec.containers[0].ports = [{ containerPort: 8080, hostPort: 8080 }] }],
    ['to run as root', p => { p.spec.securityContext.runAsUser = 0; p.spec.securityContext.runAsNonRoot = false }],
    ['no system call filter', p => { p.spec.securityContext.seccompProfile.type = 'Unconfined' }],
  ]
  cases.forEach(([what, change], i) => refuses('pod-security', what, () => {
    const answer = asking(`asks-${i}`, change)
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain('violates PodSecurity "restricted')
  }))
})
