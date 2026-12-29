/**
 * Which machine keeps a project's files, on a Site of several (ADR-0242), and which of them this process works for. The
 * Site's own process works for the first machine's projects, people's own files and the organisation's; each machine
 * after it has a process of its own (homeBoot.ts), so one that stops answering holds up its own projects' work alone.
 *
 * The rows are written by the Site's own process and by nothing else, and told to the others before any request that
 * depends on them. Everywhere else there is one process and it works for all.
 */
import { prisma } from '#db'
import { CLUSTER_ENV } from '@agenthix/core'

export type Homes = Record<string, string>
export type Owner = { ownerType: string; ownerId: string }

const setting = (name: string) => process.env[name]?.trim() || null

/** Where a process for another machine than the first calls the Site; null in the Site's own process. */
export const siteLinkAddress = (): string | null => setting(CLUSTER_ENV.siteLink)
export const isHomeProcess = (): boolean => siteLinkAddress() !== null
const ownMachine = (): string | null => setting(CLUSTER_ENV.machine)

let homes = new Map<string, string>()

export async function loadHomes(): Promise<void> {
  if (!ownMachine()) return
  const rows = await prisma.projectHome.findMany({ select: { projectId: true, machine: true } })
  setHomes(Object.fromEntries(rows.map(r => [r.projectId, r.machine])))
}

export function setHomes(value: Homes): void {
  homes = new Map(Object.entries(value))
}

export const homesNow = (): Homes => Object.fromEntries(homes)

/** The machine after the first that keeps this owner's files; null when that is the first machine. */
export function awayHomeOf(owner: Owner | null | undefined): string | null {
  if (!owner || owner.ownerType !== 'project') return null
  const machine = homes.get(owner.ownerId)
  if (!machine) return null
  return !isHomeProcess() && machine === ownMachine() ? null : machine
}

/** The machines after the first that keep any project. */
export const awayMachinesInUse = (): string[] => [...new Set(homes.values())].filter(m => m !== ownMachine())

/** Whether this process works for that owner. */
export const isOurs = (owner: Owner | null | undefined): boolean => awayHomeOf(owner) === (isHomeProcess() ? ownMachine() : null)

const awayProjects = (): string[] => [...homes].filter(([, machine]) => isHomeProcess() ? machine === ownMachine() : machine !== ownMachine()).map(([id]) => id)

/**
 * The rows of owners this process works for, by the two columns that name an owner. A row without an owner is the
 * Site's own process's: `notIn` alone would leave it to nobody.
 */
function ours<T extends string, I extends string>(type: T, id: I, nullable: boolean): object {
  const projects = awayProjects()
  if (isHomeProcess()) return { [type]: 'project', [id]: { in: projects } }
  if (!projects.length) return {}
  return { OR: [...(nullable ? [{ [type]: null }] : []), { [type]: { not: 'project' } }, { [id]: { notIn: projects } }] }
}

export const ourOwners = (): object => ours('ownerType', 'ownerId', false)
export const ourSessions = (): object => ours('primaryOwnerType', 'primaryOwnerId', true)

export class NotThisProcess extends Error {}

/** Refuses a project another process works for, so a request that reached the wrong one never touches a file. */
export function assertOurs(owner: Owner): void {
  if (!isOurs(owner)) throw new NotThisProcess(`The files of ${owner.ownerType} ${owner.ownerId} are another machine's`)
}
