/** What hq asks of this site's Computers (core's protocol/computers.ts). */
import { COMPUTER_METHODS, COMPUTER_SIZES, isAppId, isAppPort, isComputerMemoryGb, type ComputerSize, type ComputerEndResult, type ComputerListResult, type ComputerOf, type ComputerOpenAppResult, type ComputerRoomResult, type ComputerSaveResult, type ComputerStartResult } from '@agenthix/core'
import { letIn } from './apps'
import { errands } from './errands'
import { computerPlace } from './place'

function idIn(params: unknown): string {
  const id = (params as { computerId?: unknown } | null)?.computerId
  if (typeof id !== 'string') throw new Error('Which Computer was not said.')
  return id
}

function ticketIn(params: unknown): string {
  const ticket = (params as { ticket?: unknown } | null)?.ticket
  if (typeof ticket !== 'string') throw new Error('What the Computer enters with was not said.')
  return ticket
}

function ofIn(params: unknown): ComputerOf {
  const of = (params as { of?: Partial<Record<keyof ComputerOf, unknown>> } | null)?.of
  if (typeof of?.projectId !== 'string' || typeof of.projectName !== 'string' || typeof of.forUserId !== 'string' || (of.environment !== null && typeof of.environment !== 'string')) throw new Error('Whose Computer it is was not said.')
  return { projectId: of.projectId, projectName: of.projectName, forUserId: of.forUserId, environment: of.environment }
}

function sizeIn(params: unknown): ComputerSize {
  const gb = (params as { memoryGb?: unknown } | null)?.memoryGb
  if (!isComputerMemoryGb(gb)) throw new Error('The Computer\'s size was not said.')
  return COMPUTER_SIZES[gb]
}

export const computerMethods = {
  [COMPUTER_METHODS.start]: async (params: unknown): Promise<ComputerStartResult> => {
    const room = await computerPlace()?.start(idIn(params), ticketIn(params), ofIn(params), sizeIn(params)) ?? 'none'
    return typeof room === 'string' ? { started: false, why: room } : { started: true, machine: room.machine }
  },
  [COMPUTER_METHODS.room]: async (params: unknown): Promise<ComputerRoomResult> => {
    const room = await computerPlace()?.room(sizeIn(params)) ?? 'none'
    return typeof room === 'string' ? { room: false, why: room } : { room: true }
  },
  [COMPUTER_METHODS.list]: async (): Promise<ComputerListResult> => ({
    computers: (await computerPlace()?.found() ?? []).map(({ id, ...rest }) => ({ computerId: id, ...rest })),
  }),
  [COMPUTER_METHODS.save]: (params: unknown): Promise<ComputerSaveResult> => errands.save(idIn(params)),
  [COMPUTER_METHODS.end]: async (params: unknown): Promise<ComputerEndResult> => {
    await computerPlace()?.end(idIn(params))
    return { ended: true }
  },
  [COMPUTER_METHODS.openApp]: (params: unknown): Promise<ComputerOpenAppResult> => {
    const { appId, port, personId } = (params ?? {}) as Record<string, unknown>
    if (!isAppId(appId) || !isAppPort(port) || typeof personId !== 'string') throw new Error('Which app, or for whom, was not said.')
    return letIn({ computerId: idIn(params), appId, port, person: personId })
  },
}
