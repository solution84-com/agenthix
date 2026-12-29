/**
 * The rules that keep a run away from its project's home machine in its place (ADR-0242): every number of them is here.
 * A run goes to another machine only when home has had no room for a while, and only to one that then still has some to
 * spare for the projects that live there. No imports: the test cluster's script reads this file directly with Node.
 */
export const OVERFLOW = {
  /** How long a run waits for its home machine before it goes to another. */
  homeFirstMs: 10_000,
  /** How often it looks again, while it waits, whether another machine has room. */
  lookAgainMs: 5_000,
  /** The share of a machine's memory that such a run leaves free there, and never less than one more run asks for. */
  memoryKeptFree: 0.25,
  /** The part of a machine's disk that must be free for such a run to go there. */
  diskFreePercent: 20,
} as const

/**
 * When the Site moves a project's home by itself (ADR-0242), which is rare: a machine that is to leave gives up all of
 * its projects, whatever these say.
 */
export const HOME_MOVES = {
  /** With less of a machine's disk free than this, its largest project that fits elsewhere moves. */
  diskLowPercent: 10,
  /** A machine is overloaded when this share of its projects' runs in the last day had to go to another machine… */
  awayPercent: 50,
  /** …of at least this many. */
  awayOfRuns: 20,
  overloadWithinMs: 24 * 60 * 60_000,
  /** After a move for either reason, how long the next one waits: its effect shows only later. */
  settleMs: 6 * 60 * 60_000,
  /** Where nothing could move, how long until its projects are measured again: that reads the whole disk. */
  againMs: 30 * 60_000,
  /** How often it is looked at. */
  lookMs: 60_000,
} as const

/** With less of its disk free than this, a machine is given no new container at all. Those that run there go on. */
export const DISK_FULL_PERCENT = 5

/** On a machine in the cluster, by its own host service: `MachineDisk` as JSON. */
export const DISK_ANNOTATION = 'agenthix.io/disk'
export type MachineDisk = { freeBytes: number; totalBytes: number }

/** None ever ends another container to make room. When several wait for one machine, a run at home goes first, and a Computer last. */
export const PRIORITIES = { home: 'agenthix-home', away: 'agenthix-away', computer: 'agenthix-computer' } as const

export function parseMachineDisk(text: string | undefined): MachineDisk | null {
  try {
    const { freeBytes, totalBytes } = JSON.parse(text ?? '') as Partial<Record<keyof MachineDisk, unknown>>
    return typeof freeBytes === 'number' && typeof totalBytes === 'number' && freeBytes >= 0 && totalBytes > 0 && freeBytes <= totalBytes ? { freeBytes, totalBytes } : null
  } catch {
    return null
  }
}
