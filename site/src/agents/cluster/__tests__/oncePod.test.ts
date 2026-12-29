import { describe, expect, it } from 'vitest'
import type { OnceAsk } from '../../runtime/containers/openOnce'
import { onceObjects } from '../oncePod'

const ROOT = '/srv/site'
const site = { machine: 'one', root: ROOT, machines: ['192.0.2.1'] }
const RUN = `${ROOT}/executor/runs/r1`
const ask = (over: Partial<OnceAsk> = {}): OnceAsk => ({
  kind: 'executor', name: 'step', image: 'image', command: ['bash', '-c', 'the-command'], user: 1001,
  folders: [{ source: `${RUN}/workflow`, target: '/run/workflow', readOnly: true }, { source: `${RUN}/out`, target: '/run/out', readOnly: false }],
  limits: { memoryBytes: 1024, cpus: 1 }, env: { A: 'the-setting' }, hiddenEnv: { B: 'the-value' }, network: { kind: 'none' }, ...over,
})
type Spec = { dnsConfig?: { nameservers: string[] }; securityContext: { sysctls?: object[] }; containers: { volumeMounts: object[] }[] }
const specOf = (a: OnceAsk) => (onceObjects(a, site).pod as { spec: Spec }).spec

describe('a container that runs one command, as a pod', () => {
  it('has time to end, which without it Kubernetes would not wait for', () => {
    expect((specOf(ask()) as { terminationGracePeriodSeconds?: number }).terminationGracePeriodSeconds).toBeGreaterThan(0)
  })
  it('holds neither the command nor a value', () => {
    expect(JSON.stringify(onceObjects(ask(), site))).not.toMatch(/the-command|the-setting|the-value/)
  })
  it("mounts each of a run's folders from the run's one volume", () => {
    const { around, volumes } = onceObjects(ask(), site)
    expect(volumes).toHaveLength(1)
    expect(JSON.stringify(around)).toContain(`"path":"${RUN}"`)
    expect(specOf(ask()).containers[0]!.volumeMounts).toEqual(expect.arrayContaining([
      { name: 'workflow-run', mountPath: '/run/workflow', subPath: 'workflow', readOnly: true },
      { name: 'workflow-run', mountPath: '/run/out', subPath: 'out', readOnly: false },
    ]))
  })
  it("asks names of its run's proxy alone, or of nothing", () => {
    expect(specOf(ask({ network: { kind: 'proxied', network: 'n', proxy: '10.0.0.5' } })).dnsConfig).toEqual({ nameservers: ['10.0.0.5'] })
    expect(specOf(ask()).dnsConfig).toEqual({ nameservers: ['127.0.0.1'] })
    expect(specOf(ask({ network: { kind: 'outside' } })).dnsConfig).toBeUndefined()
  })
  it('lets only the proxy answer on low ports', () => {
    expect(specOf(ask()).securityContext.sysctls).toBeUndefined()
    expect(specOf(ask({ network: { kind: 'proxy', network: 'n', address: '', wayOut: '' } })).securityContext.sysctls).toHaveLength(1)
  })
})
