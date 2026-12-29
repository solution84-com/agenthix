/**
 * The hardening every pod of ours starts with (ADR-0241): what Kubernetes' restricted Pod Security level demands, which
 * its namespace enforces, and a read-only root, no credential for the Kubernetes API, and no list of the cluster's
 * services in its environment, which that level does not ask for. `pod` goes into the pod's spec, `container` into
 * each container's `securityContext`.
 *
 * `fsGroup` is left out on purpose: it would change the owner and mode of every file in a mounted folder.
 */
export const restricted = {
  pod: {
    automountServiceAccountToken: false,
    enableServiceLinks: false,
    securityContext: { runAsNonRoot: true, runAsUser: 1001, runAsGroup: 1001, seccompProfile: { type: 'RuntimeDefault' } },
  },
  container: {
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ['ALL'] },
  },
} as const

/** The namespace label that makes Kubernetes refuse a pod that is not hardened as above. */
export const RESTRICTED_NAMESPACE_LABELS = { 'pod-security.kubernetes.io/enforce': 'restricted' } as const
