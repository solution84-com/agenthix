/** The organisation's rules for Computers (adr-0243). */
import { prisma } from 'wasp/server'
import { COMPUTER_MEMORY_GB, COMPUTER_TOOL_NAMES, COMPUTER_WORK_TOOL_NAMES, isComputerMemoryGb, type ComputerMemoryGb } from '@agenthix/core'
import { idleMinutesProblem, perProjectProblem } from './bounds'

export type ComputerSettings = {
  on: boolean
  /** How many a project may have at once, waiting ones included. */
  perProject: number
  idleMinutes: number
  /** Of each one started from here on. */
  memoryGb: ComputerMemoryGb
}

/** How long before a Computer nobody uses is released people are told. */
export const TOLD_BEFORE_MS = 10 * 60_000

/** Why these can't be saved, or null when they can. */
export function computerSettingsProblem(v: ComputerSettings): string | null {
  if (typeof v.on !== 'boolean') return 'The switch must be on or off.'
  const numbers = perProjectProblem(v.perProject) ?? idleMinutesProblem(v.idleMinutes)
  if (numbers) return numbers
  if (!isComputerMemoryGb(v.memoryGb)) return `A Computer has ${COMPUTER_MEMORY_GB.join(' or ')} GB of memory.`
  return null
}

export async function computerSettings(): Promise<ComputerSettings> {
  const org = await prisma.org.findFirst({ select: { computersOn: true, computersPerProject: true, computersIdleMinutes: true, computersMemoryGb: true } })
  return { on: org?.computersOn ?? false, perProject: org?.computersPerProject ?? 1, idleMinutes: org?.computersIdleMinutes ?? 60, memoryGb: isComputerMemoryGb(org?.computersMemoryGb) ? org.computersMemoryGb : 4 }
}

/** The Computers' tools an agent is not shown: all of them while the organisation has Computers off, or for a run in no project. */
export async function withheldComputerTools(inProject = true): Promise<string[]> {
  return inProject && (await computerSettings()).on ? [] : [...Object.values(COMPUTER_TOOL_NAMES), ...COMPUTER_WORK_TOOL_NAMES]
}
