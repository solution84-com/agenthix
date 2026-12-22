/** `install` and `invite-admin`: HQ installed on this machine at the address the person gives, and its first admin's link. */
import type { MachineStatus } from '../status/machineStatus'
import type { HqLinkResult, InstallResult } from '../owner/results'
import { addressProblem, isLocalAddress } from '../install/address'
import { defaultAddress } from '../install/ports'
import type { Command } from './commands'
import { ADDRESS_QUESTION, INVITATION_QUESTION, installDone, linkMade, localAddressNote } from './messages'
import { product, wrap } from './words'
import { call, confirmOrLeave, type Io, type Send } from './hostCall'

async function chooseAddress(io: Io, command: Extract<Command, { kind: 'install' }>): Promise<string | null> {
  if (command.address) {
    const problem = addressProblem(command.address)
    if (!problem) return command.address
    io.err(wrap(`HQ cannot be at ${command.address}: ${problem}. Nothing was changed.`))
    return null
  }
  io.out(['One question. Press Enter to take the answer in brackets.', '', ...ADDRESS_QUESTION].join('\n'))
  for (;;) {
    const fallback = defaultAddress(command.hqPort)
    const typed = command.yes ? '' : await io.ask(`[${fallback}] `)
    if (typed === null) {
      io.err(wrap('Nothing to ask with: run it in a terminal, or give the answer with --address <address>.'))
      return null
    }
    const address = typed.trim() || fallback
    const problem = addressProblem(address)
    if (!problem) return address
    io.err(wrap(`HQ cannot be at ${address}: ${problem}.`))
    if (command.yes) return null
  }
}

export async function install(send: Send, io: Io, command: Extract<Command, { kind: 'install' }>): Promise<number> {
  const before = await call<MachineStatus>(send, io, { op: 'machine.status' })
  const machine = before.machine.name
  io.out(`${product} ${before.machine.hostServiceVersion} — installing on ${machine}.`)
  let address: string | null
  if (before.hq) {
    address = before.hq.address
    io.out(wrap(`HQ is already installed here, at ${address}. Nothing to ask: what is stopped starts again, and nothing that is set changes.`))
  } else {
    address = await chooseAddress(io, command)
    if (!address) return 1
    if (isLocalAddress(address)) io.out(localAddressNote(address, machine))
    io.out(wrap(`HQ always comes with a site, ${machine}, where agents work; nothing to ask.`))
  }
  io.out('')
  const ports = { ...(command.hqPort === undefined ? {} : { hqPort: command.hqPort }), ...(command.consolePort === undefined ? {} : { consolePort: command.consolePort }) }
  const result = await call<InstallResult>(send, io, { op: 'machine.install', address, ...ports, ...(command.demo ? { demo: true } : {}), ...(command.filesHost ? { filesHost: command.filesHost } : {}), ...(command.imageTag ? { imageTag: command.imageTag } : {}) })
  io.out('')
  io.out(installDone(result, machine))
  return 0
}

export async function inviteAdmin(send: Send, io: Io, yes: boolean): Promise<number> {
  const status = await call<MachineStatus>(send, io, { op: 'machine.status' })
  const people = status.hq?.answer?.users ?? 0
  if (status.hq?.answer && people > 0) {
    io.out(INVITATION_QUESTION(people))
    if (!(await confirmOrLeave(io, 'Make it?', yes))) return 1
  }
  const made = await call<HqLinkResult>(send, io, { op: 'hq.inviteAdmin' })
  io.out(linkMade(made, status.hq?.address ?? ''))
  return 0
}
