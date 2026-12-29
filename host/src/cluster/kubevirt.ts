/**
 * How KubeVirt is set up on a Site (ADR-0243). Plain data with no imports, like k3s.ts, for the same reason.
 *
 * The system call filter is what lets a Computer's pod pass the restricted Pod Security level its namespace enforces:
 * KubeVirt leaves it out unless told, and its pod is then refused. It costs a live move of a running virtual machine
 * between machines by post-copy, which needs a call the filter refuses, and a Computer is never moved.
 */
export const KUBEVIRT_SETTINGS = {
  apiVersion: 'kubevirt.io/v1', kind: 'KubeVirt', metadata: { name: 'kubevirt', namespace: 'kubevirt' },
  spec: {
    imagePullPolicy: 'IfNotPresent',
    infra: { replicas: 1 },
    // What runs them is on the machines that may have one, and on no other (computers.ts).
    workloads: { nodePlacement: { affinity: { nodeAffinity: { requiredDuringSchedulingIgnoredDuringExecution: { nodeSelectorTerms: [{ matchExpressions: [{ key: 'agenthix.io/computers', operator: 'Exists' }] }] } } } } },
    configuration: {
      seccompConfiguration: { virtualMachineInstanceProfile: { customProfile: { runtimeDefaultProfile: true } } },
      virtTemplateDeployment: { enabled: false },
    },
  },
} as const

/**
 * What is changed in the release's own manifest. As written there, KubeVirt's parts end agents at work where a machine
 * has no room for both; here they wait for room, after every run and before a Computer (siteRules.ts has those two), since
 * agents' runs go first. One operator does for a Site, as one of each other part.
 */
export const KUBEVIRT_CHANGES = {
  PriorityClass: { value: -15, preemptionPolicy: 'Never' },
  operator: { replicas: 1 },
} as const
