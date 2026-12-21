/** `scheduled`, `schedule cancel | change` and `schedule`: the changes set for later on this machine. */
import type { HostFigures, ScheduledChange } from '@agenthix/core'
import type { UpgradePartway } from '../upgrades/status'
import type { Command } from './commands'
import { atTime, resizeRequest, scheduleCancelled, scheduleChanged, scheduledDone, scheduledText } from './scheduled'
import { wrap } from './words'
import { call, type Io, type Send } from './hostCall'

export async function scheduled(command: Extract<Command, { kind: 'scheduled' | 'scheduleCancel' | 'scheduleChange' | 'schedule' }>, send: Send, io: Io, now: Date): Promise<number> {
  if (command.kind === 'scheduled') {
    const r = await call<{ machine: string; changes: ScheduledChange[]; upgradePartway?: UpgradePartway | null }>(send, io, { op: 'scheduled.list' })
    io.out(scheduledText(r.changes, r.machine, now, r.upgradePartway))
    return 0
  }
  if (command.kind === 'scheduleCancel') {
    const r = await call<{ change: ScheduledChange }>(send, io, { op: 'schedule.cancel', changeId: command.id })
    io.out(scheduleCancelled(r.change, now))
    return 0
  }
  const at = atTime(command.at, now)
  if ('problem' in at) {
    io.err(wrap(at.problem))
    return 2
  }
  if (command.kind === 'scheduleChange') {
    const r = await call<{ change: ScheduledChange }>(send, io, { op: 'schedule.change', changeId: command.id, at: at.at })
    io.out(scheduleChanged(r.change, now))
    return 0
  }
  const figures = await call<HostFigures>(send, io, { op: 'figures.read' })
  const r = await call<{ change: ScheduledChange }>(send, io, resizeRequest(figures, command.change.capacity, at.at))
  io.out(scheduledDone(r.change, now))
  return 0
}
