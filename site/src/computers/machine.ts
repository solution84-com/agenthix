/**
 * One Computer in the cluster: a virtual machine in a namespace of its own (ADR-0243). Never a `VirtualMachine`, which
 * KubeVirt would start again: each start is a new one, and it ends with its disk.
 */
import { COMPUTER_KIND, COMPUTER_SIZE, computerNamespace, PRIORITIES, type ComputerSize } from '@agenthix/core'

export const COMPUTER = 'computer'

export type ComputerMachine = {
  id: string
  /** By its name in the cluster. */
  machine: string
  /** Holds the disk and the kernel (computer/docker/Dockerfile). */
  image: string
  /** What it is told as it starts. Kubernetes keeps it, so nothing in it may be worth anything once it was used. */
  told: object
  size?: ComputerSize
}

/**
 * It stays where it is however long its machine is away. Without these the cluster gives up what runs on a machine it has
 * not heard from for 5 minutes, and a machine that was only cut off would end the Computer, unsaved, once it is back.
 */
const STAYS = ['not-ready', 'unreachable'].map(what => ({ key: `node.kubernetes.io/${what}`, operator: 'Exists', effect: 'NoExecute' }))

const mebibytes = (bytes: number) => `${bytes / 1024 ** 2}Mi`

export function computerMachine({ id, machine, image, told, size = COMPUTER_SIZE }: ComputerMachine): object {
  const { cpus, memoryBytes, cpuAsked } = size
  return {
    apiVersion: 'kubevirt.io/v1', kind: 'VirtualMachineInstance',
    metadata: { namespace: computerNamespace(id), name: COMPUTER, labels: { 'agenthix.io/kind': COMPUTER_KIND } },
    spec: {
      nodeSelector: { 'kubernetes.io/hostname': machine },
      priorityClassName: PRIORITIES.computer,
      tolerations: STAYS,
      // Saving work comes before this, while it runs. What is left by then has no more to say.
      terminationGracePeriodSeconds: 0,
      domain: {
        cpu: { cores: cpus }, memory: { guest: mebibytes(memoryBytes) }, resources: { requests: { cpu: cpuAsked } },
        firmware: { kernelBoot: { container: { image, kernelPath: '/boot/kernel', imagePullPolicy: 'IfNotPresent' }, kernelArgs: 'root=/dev/vda rw console=ttyAMA0 console=ttyS0 quiet panic=5' } },
        devices: {
          disks: [{ name: 'system', disk: { bus: 'virtio' } }, { name: 'told', disk: { bus: 'virtio' } }],
          interfaces: [{ name: 'default', masquerade: {} }],
          rng: {},
          autoattachGraphicsDevice: false,
        },
      },
      networks: [{ name: 'default', pod: {} }],
      volumes: [
        { name: 'system', containerDisk: { image, path: '/disk/disk.qcow2', imagePullPolicy: 'IfNotPresent' } },
        { name: 'told', cloudInitNoCloud: { userData: JSON.stringify(told) } },
      ],
    },
  }
}
