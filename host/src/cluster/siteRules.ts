/**
 * What the cluster itself refuses the Site (ADR-0241), beyond what its account's rights leave out (siteAccount.ts): the
 * host service applies these rules, and the Site's account must have no right to change them. The Site makes
 * namespaces, pods and volumes, so without them a taken-over Site could give a pod the machine's whole disk, or start
 * one where nothing holds it to the restricted level. Plain data.
 */
import { PRIORITIES } from '@agenthix/core'

/** The label a namespace of ours carries, and what it may say. */
export const KIND_LABEL = 'agenthix.io/kind'
const KINDS = ['runs', 'computer']

/** How the name of a namespace the Site makes starts, by which a volume's rule tells it from every other. */
const NAMESPACE = `^agenthix-(${KINDS.join('|')})-[a-z0-9-]+$`

/** A run's alone: a Computer is given no folder of the Site's. */
const RUNS_NAMESPACE = '^agenthix-runs-[a-z0-9-]+$'

const ENFORCE = 'pod-security.kubernetes.io/enforce'

/** An id as the Site's storage takes one: it never starts with a dot, so it is never `..`. */
const ID = '[A-Za-z0-9_][A-Za-z0-9._-]*'

/**
 * The only folders a volume may be, under the Site's root: a place's writable half and its code, a runner's own home,
 * staging and scratch, a workflow run's folder, a sign-in's and a file read's. Each one's parent is the Site's, so no
 * agent can put a link in its place.
 */
const FOLDERS = [
  `(projects|users)/${ID}/(container|code)`,
  `(homes|run-staging|run-scratch)/(projects/${ID}|users/${ID}/${ID})`,
  `executor/runs/${ID}`,
  `(sign-ins|git-file-reads)/${ID}`,
]

export type SiteRules = {
  /** The Site's folder on every machine. */
  root: string
  /** The Site's account, as Kubernetes names it: `system:serviceaccount:<namespace>:<name>`. */
  account: string
}

type Rule = { apiGroups: string[]; apiVersions: string[]; operations: string[]; resources: string[]; scope?: 'Namespaced' | 'Cluster' }

const rule = (name: string, resourceRules: Rule[], validations: { expression: string; message: string }[], account: string) => [
  {
    apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicy', metadata: { name },
    spec: {
      failurePolicy: 'Fail',
      matchConstraints: { resourceRules },
      matchConditions: [{ name: 'the-site', expression: `request.userInfo.username == '${account}'` }],
      validations,
    },
  },
  {
    apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicyBinding', metadata: { name },
    spec: { policyName: name, validationActions: ['Deny'] },
  },
]

/** What must hold of the object as it was and as it will be, whichever of the two there is. */
const both = (holds: (object: string) => string) => ['oldObject', 'object'].map(o => `(${o} == null || (${holds(o)}))`).join(' && ')

const labelled = (object: string) => `has(${object}.metadata.labels) && '${KIND_LABEL}' in ${object}.metadata.labels`

/**
 * A run away from its project's home comes after those at home when both wait for one machine, and is ended before them when
 * a machine's disk is full; a Computer before either. None ends another to take its place: Kubernetes' own default would.
 */
const priorities = (): object[] => [
  { name: PRIORITIES.home, value: 0, globalDefault: true, description: 'A run on the home machine of its project, and all else that names no other' },
  { name: PRIORITIES.away, value: -10, globalDefault: false, description: 'A run away from the home machine of its project' },
  { name: PRIORITIES.computer, value: -20, globalDefault: false, description: 'A Computer' },
].map(({ name, ...rest }) => ({ apiVersion: 'scheduling.k8s.io/v1', kind: 'PriorityClass', metadata: { name }, preemptionPolicy: 'Never', ...rest }))

export function siteRules({ root, account }: SiteRules): object[] {
  if (!/^(\/[A-Za-z0-9_.-]+)+$/.test(root) || root.split('/').some(p => p === '.' || p === '..')) throw new Error(`The Site's folder has a name these rules can't hold: ${root}`)
  // A project's are in the folder of its home machine (core's homeFolder).
  const folder = `^${root.replaceAll('.', '[.]')}(-homes/[a-z0-9-]+)?/(${FOLDERS.join('|')})$`
  return [
    ...priorities(),
    ...rule('agenthix-volumes', [{ apiGroups: [''], apiVersions: ['v1'], operations: ['CREATE', 'UPDATE', 'DELETE'], resources: ['persistentvolumes', 'persistentvolumes/*'] }], [
      { expression: both(o => `has(${o}.spec.local) && ${o}.spec.local.path.matches(r'${folder}')`), message: "a volume is only ever one of a place's own folders" },
      {
        expression: both(o => `has(${o}.spec.claimRef) && has(${o}.spec.claimRef.name) && has(${o}.spec.claimRef.namespace) && ${o}.spec.claimRef.namespace.matches('${RUNS_NAMESPACE}')`),
        message: "a volume is kept for one claim, in a namespace of the Site's runs",
      },
      { expression: "object == null || object.spec.persistentVolumeReclaimPolicy == 'Retain'", message: 'a volume leaves its folder as it is when it goes' },
    ], account),
    ...rule('agenthix-site-namespaces', [{ apiGroups: [''], apiVersions: ['v1'], operations: ['CREATE', 'UPDATE', 'DELETE'], resources: ['namespaces', 'namespaces/*'] }], [
      { expression: `oldObject == null || (${labelled('oldObject')})`, message: "the Site changes no namespace but its runs' and Computers'" },
      {
        expression: `object == null || (object.metadata.name.matches('${NAMESPACE}') && ${labelled('object')} && object.metadata.labels['${KIND_LABEL}'] in ${JSON.stringify(KINDS).replaceAll('"', "'")}`
          + ` && '${ENFORCE}' in object.metadata.labels && object.metadata.labels['${ENFORCE}'] == 'restricted' && !('${ENFORCE}-version' in object.metadata.labels))`,
        message: 'a namespace the Site makes is held to the restricted level',
      },
    ], account),
    ...rule('agenthix-site-pods', [{ apiGroups: [''], apiVersions: ['v1'], operations: ['CREATE', 'UPDATE'], resources: ['pods'] }], [
      {
        expression: `!has(object.spec.priorityClassName) || object.spec.priorityClassName in ${JSON.stringify(Object.values(PRIORITIES)).replaceAll('"', "'")}`,
        message: "a run is never given another part of the cluster's place",
      },
    ], account),
    ...rule('agenthix-site-computers', [{ apiGroups: ['kubevirt.io'], apiVersions: ['*'], operations: ['CREATE', 'UPDATE'], resources: ['virtualmachineinstances'] }], [
      {
        expression: "has(object.spec.volumes) && object.spec.volumes.all(v, has(v.containerDisk) || has(v.cloudInitNoCloud))",
        message: 'a Computer has the disk of its image and what it is told as it starts, and nothing of the machine or the cluster',
      },
      {
        expression: "has(object.spec.networks) && object.spec.networks.all(n, has(n.pod)) && object.spec.domain.devices.interfaces.all(i, has(i.masquerade))",
        message: "a Computer is on its own pod's network alone",
      },
      {
        expression: "!has(object.spec.domain.devices.hostDevices) && !has(object.spec.domain.devices.gpus)",
        message: "a Computer is given none of the machine's devices",
      },
      { expression: `has(object.spec.priorityClassName) && object.spec.priorityClassName == '${PRIORITIES.computer}'`, message: 'a Computer comes after every run' },
    ], account),
    ...rule('agenthix-site-objects', [{ apiGroups: ['*'], apiVersions: ['*'], operations: ['CREATE', 'UPDATE', 'DELETE', 'CONNECT'], resources: ['*/*'], scope: 'Namespaced' }], [
      { expression: `namespaceObject != null && ${labelled('namespaceObject')}`, message: "the Site acts only in its runs' and Computers' namespaces" },
    ], account),
  ]
}
