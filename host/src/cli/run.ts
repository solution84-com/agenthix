/**
 * Runs one CLI command against the owner socket and prints what a person reads. Every exit code means one
 * thing: 0 done, 1 refused or failed, 2 not a command, 3 the host service does not answer.
 */
import type { HostFigures, LogLineFigure } from '@agenthix/core'
import type { MachineStatus } from '../status/machineStatus'
import type { HqLinkResult } from '../owner/results'
import type { Command } from './commands'
import { helpText, linkMade, userNotFound } from './messages'
import { hostContainer } from './hostContainer'
import { capacityChanged, capacityText, setCapacityFrom } from './capacity'
import { statusText, type StatusWithBackups } from './statusText'
import { backupCommand } from './backups'
import { cmd, wrap } from './words'
import { upgradeCommand } from './upgrades'
import { lifecycleCommand } from './lifecycle'
import { consoleCommand } from './console'
import { hqAddressCommand } from './hqAddress'
import { filesAddressCommand } from './filesAddress'
import { moveCommand, moveRecoverCommand } from './move'
import { cloudCommand } from './cloud'
import { providerCommand, type ProviderAnswer } from './provider'
import { uninstallCommand } from './uninstall'
import { demoCommand } from './demo'
import { call, confirm, confirmOrLeave, Refused, type Io, type Send } from './hostCall'
import { install, inviteAdmin } from './install'
import { frontDoor } from './frontDoorCommand'
import { scheduled } from './scheduledCommand'

export type { Io, Send } from './hostCall'

function logLines(lines: LogLineFigure[]): string {
  if (lines.length === 0) return 'No log lines yet.'
  const width = Math.max(...lines.map(l => l.service.length))
  return lines.map(l => `${l.service.padEnd(width)}  ${l.at}  ${l.message}`).join('\n')
}

export async function runCommand(command: Command, send: Send, io: Io, version: string | null, now: () => Date = () => new Date()): Promise<number> {
  try {
    switch (command.kind) {
      case 'help':
        io.out(helpText(version, command.topic))
        return 0
      case 'usage':
        io.err(`${wrap(command.message)}\n${cmd('help')} lists every command.`)
        return 2
      case 'status':
        io.out(statusText(await call<StatusWithBackups>(send, io, { op: 'machine.status' })))
        return 0
      case 'install':
        return await install(send, io, command)
      case 'inviteAdmin':
        return await inviteAdmin(send, io, command.yes)
      case 'resetPassword': {
        const status = await call<MachineStatus>(send, io, { op: 'machine.status' })
        const made = await call<HqLinkResult>(send, io, { op: 'hq.resetPassword', user: command.user })
        io.out(linkMade(made, status.hq?.address ?? '', command.user))
        return 0
      }
      case 'capacity': {
        const figures = await call<HostFigures>(send, io, { op: 'figures.read' })
        io.out(capacityText(figures.machine.name, figures.ceilings))
        return 0
      }
      case 'capacitySet':
        io.out(capacityChanged(await setCapacityFrom(request => call(send, io, request), command.change)))
        return 0
      case 'frontDoor':
        return await frontDoor(send, io, command)
      case 'frontDoorInstallation': {
        const r = await call<{ installations: string[] }>(send, io, { op: 'frontDoor.installation', namespace: command.namespace, ...(command.remove ? { remove: true } : {}) })
        io.out(wrap(r.installations.length
          ? `The front door serves this installation's HQ and the installation${r.installations.length === 1 ? '' : 's'} ${r.installations.join(', ')}.`
          : "The front door serves this installation's HQ alone."))
        return 0
      }
      case 'backupNow':
      case 'backupExport':
      case 'backupLocation':
      case 'backupRecoveryKey':
      case 'restore':
        return await backupCommand(command, request => call(send, io, request), { ...io, confirm: q => confirm(io, q, false) })
      case 'scheduled':
      case 'scheduleCancel':
      case 'scheduleChange':
      case 'schedule':
        return await scheduled(command, send, io, now())
      case 'upgrade':
      case 'upgradeBuilt':
      case 'upgrades':
      case 'upgradesHost':
        return await upgradeCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) }, now())
      case 'suspend':
      case 'resume':
      case 'erase':
      case 'restoreErased':
      case 'unlock':
        return await lifecycleCommand(command, request => call(send, io, request), { ...io, confirm: q => confirmOrLeave(io, q, false) }, now())
      case 'consoleConnect':
      case 'consoleDisconnect':
      case 'consoleInstall':
      case 'consoleRemove':
      case 'consolePort':
      case 'consoleCode':
      case 'fleetAdmin':
        return await consoleCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) }, now())
      case 'hqFilesAddress':
        return await filesAddressCommand(command, request => call(send, io, request), io.out)
      case 'hqAddress':
      case 'siteHqAddress':
      case 'consoleHqAddress':
        return await hqAddressCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) })
      case 'moveCode':
        return await moveCommand(command, request => call(send, io, request), io, now())
      case 'moveRecover':
        return await moveRecoverCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) })
      case 'cloudConnect':
      case 'cloudDisconnect':
      case 'remoteOn':
      case 'remoteOff':
      case 'resetCode':
        return await cloudCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) })
      case 'providerAdd':
      case 'providerList':
      case 'providerRemove':
        return await providerCommand(command, request => call<ProviderAnswer>(send, io, request), {
          ...io, secret: io.secret ?? io.ask, confirm: (q, yes) => confirmOrLeave(io, q, yes),
        })
      case 'demoReset':
        return await demoCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) })
      case 'uninstall':
        return await uninstallCommand(command, request => call(send, io, request), { ...io, confirm: (q, yes) => confirmOrLeave(io, q, yes) })
      case 'logs': {
        const r = await call<{ lines: LogLineFigure[] }>(send, io, { op: 'logs.read', target: command.target, service: command.service, limit: command.lines })
        io.out(logLines(r.lines))
        return 0
      }
    }
  } catch (err) {
    if (err instanceof Refused) {
      const user = command.kind === 'resetPassword' || command.kind === 'fleetAdmin' ? command.user : null
      io.err(user !== null && err.refusal.code === 'not_found' ? userNotFound(user) : wrap(err.refusal.message))
      return 1
    }
    io.err(wrap(`The host service is not answering inside its container. Restart it with: docker restart ${hostContainer()}`))
    return 3
  }
}
