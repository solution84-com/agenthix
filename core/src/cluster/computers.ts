/**
 * Computers in a Site's cluster (ADR-0243): which machines may run them, as the host service says it on each, and every
 * number of what one is given.
 */

/** What the machine's processor offers, said by its own host service. */
export const VIRTUALISATION_ANNOTATION = 'agenthix.io/hardware-virtualisation'
/** On a machine that has what a Computer needs. */
export const COMPUTERS_LABEL = 'agenthix.io/computers'
/** `on`: Computers may be started there. `ending`: those there go on to their end, and no other is started. */
export type MachineComputers = 'on' | 'ending'
export const isMachineComputers = (v: unknown): v is MachineComputers => v === 'on' || v === 'ending'
/** On a Computer's namespace, with `KIND_LABEL`'s value below. */
export const COMPUTER_KIND = 'computer'
/** On the same: whose it is, as JSON (`ComputerOf`), so that it is there for as long as the Computer is. */
export const COMPUTER_OF = 'agenthix.io/of'
const NAMESPACE_PREFIX = 'agenthix-computer-'
const COMPUTER_ID = /^[a-z0-9]([a-z0-9-]{0,34}[a-z0-9])?$/
/** hq's row id: it names what the cluster holds. */
export const isComputerId = (v: unknown): v is string => typeof v === 'string' && COMPUTER_ID.test(v)
export function computerNamespace(id: string): string {
  if (!isComputerId(id)) throw new Error('Not a Computer\'s id.')
  return `${NAMESPACE_PREFIX}${id}`
}
/** The id in a namespace's name; null for any other namespace. */
export function computerIdOf(namespace: string): string | null {
  const id = namespace.startsWith(NAMESPACE_PREFIX) ? namespace.slice(NAMESPACE_PREFIX.length) : ''
  return isComputerId(id) ? id : null
}

/**
 * What a Computer is given, and what it leaves. A machine must have all of its memory free: a virtual machine takes what
 * it was given and gives nothing back, unlike a run, which asks for little and grows. Its processors are shared.
 */
export type ComputerSize = { cpus: number; memoryBytes: number; cpuAsked: string; aroundBytes: number; memoryKeptFree: number; diskFreePercent: number }
/** What an organisation may choose between, by gigabytes of memory. */
export const COMPUTER_MEMORY_GB = [4, 12] as const
export type ComputerMemoryGb = (typeof COMPUTER_MEMORY_GB)[number]
export const isComputerMemoryGb = (v: unknown): v is ComputerMemoryGb => COMPUTER_MEMORY_GB.some(gb => gb === v)

const size = (memoryGb: ComputerMemoryGb, cpus: number, cpuAsked: string): ComputerSize => ({
  cpus,
  memoryBytes: memoryGb * 1024 ** 3,
  /** What it asks of the machine's processors when others want them too. */
  cpuAsked,
  /** What KubeVirt's own programs around it take, by its count for the larger, rounded up. */
  aroundBytes: 450 * 1024 ** 2,
  /** The share of a machine's memory left free for runs once it is there. */
  memoryKeptFree: 0.25,
  /** The part of a machine's disk that must be free for one to start: what it writes is on it until it ends. */
  diskFreePercent: 25,
})
export const COMPUTER_SIZES: Readonly<Record<ComputerMemoryGb, ComputerSize>> = { 4: size(4, 2, '500m'), 12: size(12, 4, '1') }
export const COMPUTER_SIZE = COMPUTER_SIZES[4]
