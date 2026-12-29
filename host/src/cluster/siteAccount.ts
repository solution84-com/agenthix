/**
 * The account the Site calls its cluster with, and the few rights it has there (ADR-0241): to make its runs' and
 * Computers' namespaces and what goes in them, and to run commands in their pods. What it may make even of those is
 * narrowed by the cluster's own rules (siteRules.ts). It reads no secret of the cluster's and changes no right,
 * no rule and no machine. Plain data with no imports.
 */
export const SITE_ACCOUNT = 'agenthix-site'
const NAME = SITE_ACCOUNT

const right = (apiGroups: string[], resources: string[], verbs: string[]) => ({ apiGroups, resources, verbs })

/** Its name as Kubernetes gives it to the cluster's rules. */
export const siteAccountName = (namespace: string) => `system:serviceaccount:${namespace}:${NAME}`

export function siteAccount(namespace: string): object[] {
  return [
    { apiVersion: 'v1', kind: 'ServiceAccount', metadata: { namespace, name: NAME }, automountServiceAccountToken: false },
    {
      apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'ClusterRole', metadata: { name: NAME },
      // `patch` makes an object or brings the one there up to date; `create` alone would do for neither.
      rules: [
        right([''], ['namespaces', 'persistentvolumes', 'persistentvolumeclaims', 'configmaps'], ['create', 'get', 'patch', 'delete']),
        // To find what a Site that stopped left behind.
        right([''], ['namespaces', 'persistentvolumes'], ['list']),
        // No run may reach a machine's address, so it asks which there are.
        right([''], ['nodes'], ['list']),
        right(['networking.k8s.io'], ['networkpolicies'], ['create', 'get', 'patch']),
        right([''], ['pods'], ['create', 'get', 'list', 'watch', 'delete']),
        right([''], ['pods/exec'], ['create', 'get']),
        right(['kubevirt.io'], ['virtualmachineinstances'], ['create', 'get', 'list', 'delete']),
      ],
    },
    {
      apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'ClusterRoleBinding', metadata: { name: NAME },
      roleRef: { apiGroup: 'rbac.authorization.k8s.io', kind: 'ClusterRole', name: NAME },
      subjects: [{ kind: 'ServiceAccount', namespace, name: NAME }],
    },
  ]
}
