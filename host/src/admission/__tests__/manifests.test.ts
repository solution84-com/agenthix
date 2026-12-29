import { describe, expect, it } from 'vitest'
import { restricted } from '@agenthix/core'
import { ADMISSION_NAMESPACE, admissionManifests } from '../manifests'
import { PASSES_FOLDER } from '../passes'

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- Kubernetes objects, read by path
const manifests = admissionManifests({ image: 'host:1', certificate: 'c', key: 'k', authority: 'a', machine: 'm1', folder: '/var/lib/checked' }) as Any[]
const of = (kind: string) => manifests.find(m => m.kind === kind)!

describe("the signing check's gate @SC-2621", () => {
  const [webhook] = of('ValidatingWebhookConfiguration').webhooks

  it('refuses when the check does not answer', () => expect(webhook.failurePolicy).toBe('Fail'))
  it('asks about a pod when it is made, changed, or given a further container', () => {
    expect(webhook.rules).toEqual([expect.objectContaining({ operations: ['CREATE', 'UPDATE'], resources: ['pods', 'pods/ephemeralcontainers'] })])
  })
  it('leaves out only the namespaces the host service alone writes to', () => {
    expect(webhook.namespaceSelector.matchExpressions).toEqual([{ key: 'kubernetes.io/metadata.name', operator: 'NotIn', values: ['kube-system', 'kubevirt', ADMISSION_NAMESPACE] }])
  })
})

it('runs as hardened as what it checks @SC-2621', () => {
  const { spec } = of('Deployment').spec.template
  expect(spec).toMatchObject(restricted.pod)
  // Nor is it ended before what it checks when memory runs out: no agent would be let in until it was back.
  expect(spec.priorityClassName).toBe('system-node-critical')
  expect(spec.containers[0].securityContext).toEqual(restricted.container)
  expect(of('Namespace').metadata.labels['pod-security.kubernetes.io/enforce']).toBe('restricted')
})

describe('what it remembers @SC-2621', () => {
  const volume = of('PersistentVolume')
  const claim = of('PersistentVolumeClaim')

  it("is a folder of the machine named, kept for the check's own claim and never emptied", () => {
    expect(volume.spec).toMatchObject({
      local: { path: '/var/lib/checked' },
      persistentVolumeReclaimPolicy: 'Retain',
      claimRef: { kind: 'PersistentVolumeClaim', namespace: ADMISSION_NAMESPACE, name: claim.metadata.name },
      nodeAffinity: { required: { nodeSelectorTerms: [{ matchExpressions: [{ key: 'kubernetes.io/hostname', operator: 'In', values: ['m1'] }] }] } },
    })
  })
  it('comes from that volume and no other', () => {
    expect(claim.metadata.namespace).toBe(ADMISSION_NAMESPACE)
    expect(claim.spec).toMatchObject({ volumeName: volume.metadata.name, storageClassName: '' })
  })
  it('is mounted where the check keeps it', () => {
    const { spec } = of('Deployment').spec.template
    const { name } = spec.volumes.find((v: Any) => v.persistentVolumeClaim?.claimName === claim.metadata.name)
    expect(spec.containers[0].volumeMounts).toContainEqual({ name, mountPath: PASSES_FOLDER })
  })
  it('is written by one check at a time', () => expect(of('Deployment').spec).toMatchObject({ replicas: 1, strategy: { type: 'Recreate' } }))
})
