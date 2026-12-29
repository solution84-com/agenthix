/**
 * What the host service applies to a Site's cluster to make the signing check its admission gate (ADR-0241). Plain
 * objects, sent to the Kubernetes API as JSON.
 *
 * The gate covers every namespace but three, which only the host service writes to: Kubernetes' own, KubeVirt's, and
 * the check's, which could otherwise never start. What runs in them comes from pinned content (cluster/pins.ts), and
 * the host service verifies the check's own image before it applies this.
 */
import { CLUSTER_PORTS, restricted, RESTRICTED_NAMESPACE_LABELS } from '@agenthix/core'
import { NEEDED_HERE } from '../cluster/k3s'
import { PASSES_FOLDER } from './passes'

export const ADMISSION_NAMESPACE = 'agenthix-admission'
const NAME = 'image-signatures'
const labels = { app: NAME }

/** The name the check answers under, which its certificate must carry. */
export const ADMISSION_HOST = `${NAME}.${ADMISSION_NAMESPACE}.svc`

export type AdmissionParts = {
  /** The host service's own image. */
  image: string
  /** PEM: the check's certificate and key, and the authority that signed the certificate. */
  certificate: string
  key: string
  authority: string
  /**
   * Where the check keeps what passed: a machine, by its name in the cluster, and a folder there, which its caller makes
   * for the pods' user alone (1001, mode 0700). It must be outside every folder the Site may make a volume of
   * (cluster/siteRules.ts): whoever writes it decides what runs.
   */
  machine: string
  folder: string
  /** Further namespaces only the host service writes to, whose images it fixes itself: the Site's database. */
  exempt?: readonly string[]
}

/** The volume and the claim that hold what passed. */
const PASSES = 'passed-images'
export const ADMISSION_VOLUME = `${ADMISSION_NAMESPACE}-${PASSES}`

/** The folder as a volume only the check's claim may take, and a claim that takes no other volume. */
function passesVolume(machine: string, folder: string): object[] {
  const shared = { storageClassName: '', accessModes: ['ReadWriteOnce'], volumeMode: 'Filesystem' }
  // Kubernetes asks for a size, and does not hold a local folder to it: the check bounds its file itself.
  const storage = '1Mi'
  return [
    {
      apiVersion: 'v1', kind: 'PersistentVolume', metadata: { name: ADMISSION_VOLUME },
      spec: {
        ...shared,
        capacity: { storage },
        persistentVolumeReclaimPolicy: 'Retain',
        claimRef: { apiVersion: 'v1', kind: 'PersistentVolumeClaim', namespace: ADMISSION_NAMESPACE, name: PASSES },
        local: { path: folder },
        nodeAffinity: { required: { nodeSelectorTerms: [{ matchExpressions: [{ key: 'kubernetes.io/hostname', operator: 'In', values: [machine] }] }] } },
      },
    },
    {
      apiVersion: 'v1', kind: 'PersistentVolumeClaim', metadata: { name: PASSES, namespace: ADMISSION_NAMESPACE },
      spec: { ...shared, volumeName: ADMISSION_VOLUME, resources: { requests: { storage } } },
    },
  ]
}

const base64 = (text: string) => Buffer.from(text).toString('base64')

export function admissionManifests({ image, certificate, key, authority, machine, folder, exempt = [] }: AdmissionParts): object[] {
  const metadata = { name: NAME, namespace: ADMISSION_NAMESPACE }
  return [
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: ADMISSION_NAMESPACE, labels: RESTRICTED_NAMESPACE_LABELS } },
    { apiVersion: 'v1', kind: 'Secret', metadata, type: 'kubernetes.io/tls', data: { 'tls.crt': base64(certificate), 'tls.key': base64(key) } },
    ...passesVolume(machine, folder),
    {
      apiVersion: 'apps/v1', kind: 'Deployment', metadata,
      spec: {
        replicas: 1,
        // The old check stops before the new one starts, so two never write the file.
        strategy: { type: 'Recreate' },
        selector: { matchLabels: labels },
        template: {
          metadata: { labels },
          spec: {
            ...restricted.pod,
            // Without it no agent's container is let in.
            ...NEEDED_HERE,
            containers: [{
              name: 'check', image, imagePullPolicy: 'IfNotPresent',
              command: ['/sbin/tini', '--', 'node', '--enable-source-maps', '/app/dist/admission.js'],
              // cosign keeps Sigstore's root of trust under its home.
              env: [{ name: 'HOME', value: '/tmp' }],
              ports: [{ containerPort: CLUSTER_PORTS.admission }],
              readinessProbe: { httpGet: { path: '/ready', port: CLUSTER_PORTS.admission, scheme: 'HTTPS' } },
              resources: { requests: { cpu: '20m', memory: '96Mi' }, limits: { memory: '512Mi' } },
              securityContext: restricted.container,
              volumeMounts: [{ name: 'tls', mountPath: '/etc/admission', readOnly: true }, { name: 'tmp', mountPath: '/tmp' }, { name: PASSES, mountPath: PASSES_FOLDER }],
            }],
            volumes: [{ name: 'tls', secret: { secretName: NAME } }, { name: 'tmp', emptyDir: { sizeLimit: '256Mi' } }, { name: PASSES, persistentVolumeClaim: { claimName: PASSES } }],
          },
        },
      },
    },
    { apiVersion: 'v1', kind: 'Service', metadata, spec: { selector: labels, ports: [{ port: 443, targetPort: CLUSTER_PORTS.admission }] } },
    {
      apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingWebhookConfiguration', metadata: { name: NAME },
      webhooks: [{
        name: ADMISSION_HOST.replace(/\.svc$/, '.agenthix.internal'),
        admissionReviewVersions: ['v1'],
        sideEffects: 'None',
        // No answer is a refusal, and a check that must fetch a signature is given Kubernetes' longest wait.
        failurePolicy: 'Fail',
        timeoutSeconds: 30,
        clientConfig: { service: { name: NAME, namespace: ADMISSION_NAMESPACE, path: '/images' }, caBundle: base64(authority) },
        rules: [{ apiGroups: [''], apiVersions: ['v1'], operations: ['CREATE', 'UPDATE'], resources: ['pods', 'pods/ephemeralcontainers'] }],
        namespaceSelector: {
          matchExpressions: [{ key: 'kubernetes.io/metadata.name', operator: 'NotIn', values: ['kube-system', 'kubevirt', ADMISSION_NAMESPACE, ...exempt] }],
        },
      }],
    },
  ]
}
