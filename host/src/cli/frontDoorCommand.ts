/** `front-door show | on | off`: what the front door would serve, and turning it on after the person is told what it takes. */
import { normalisePreviewDomain, previewDomainProblem } from '@agenthix/core'
import type { MachineStatus } from '../status/machineStatus'
import type { FrontDoorCheck } from '../frontDoor/frontDoor'
import type { Command } from './commands'
import { frontDoorOffText, frontDoorOnText, frontDoorShow, frontDoorWarning, LEFT_OFF, NO_ONE_TO_ASK } from './frontDoorText'
import { call, Refused, type Io, type Send } from './hostCall'

export async function frontDoor(send: Send, io: Io, command: Extract<Command, { kind: 'frontDoor' }>): Promise<number> {
  const status = await call<MachineStatus>(send, io, { op: 'machine.status' })
  const check = await call<FrontDoorCheck>(send, io, { op: 'frontDoor.check', filesHost: command.filesHost })
  if (command.action === 'show') {
    io.out(frontDoorShow(check, status.frontDoor?.hosts ?? []))
    return 0
  }
  if (command.action === 'off') {
    await call(send, io, { op: 'frontDoor.set', on: false })
    io.out(frontDoorOffText(check, check.on))
    return 0
  }
  // A refusal needs no question, so it comes first; the service makes the same checks again before it acts.
  if (check.refusal) throw new Refused(check.refusal)
  const previewsHost = command.previewsHost === undefined ? undefined : normalisePreviewDomain(command.previewsHost)
  if (previewsHost !== undefined) {
    const problem = previewDomainProblem(previewsHost, { hqHost: new URL(check.address!).hostname, filesHost: check.filesHost })
    if (problem) throw new Refused({ code: 'malformed', message: `The preview address cannot be ${previewsHost}: ${problem}. Nothing was changed.` })
  }
  if (!check.on) {
    io.out(frontDoorWarning(check, status.machine.name))
    if (!command.takePorts) {
      const answer = await io.ask('Turn the front door on? [y/N] ')
      if (answer === null) {
        io.err(NO_ONE_TO_ASK)
        return 1
      }
      if (!/^y(es)?$/i.test(answer.trim())) {
        io.out(LEFT_OFF)
        return 1
      }
    }
  }
  await call(send, io, { op: 'frontDoor.set', on: true, confirmPorts: true, filesHost: command.filesHost, ...(previewsHost ? { previewsHost } : {}) })
  io.out(frontDoorOnText(check, previewsHost))
  return 0
}
