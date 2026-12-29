/**
 * The Computers that run on this machine, read from its own processes: so it is told without the cluster, which a
 * machine that was taken out no longer reaches. Each is a virtual machine named after its namespace. Whether its work
 * was saved can't be seen from here; one that has saved it is ended, and runs no more.
 */
import { computerIdOf, type ClusterRequest } from '@agenthix/core'
import { cmd } from '../cli/words'
import { Refusal } from '../owner/results'
import type { Machine } from './machine'

export async function computersHere(machine: Machine): Promise<string[]> {
  // The first steps fail where nothing can be looked at, which must not read as none.
  const names = await machine.script("cat /proc/1/cmdline >/dev/null; command -v grep >/dev/null; cat /proc/[0-9]*/cmdline 2>/dev/null | tr '\\0' '\\n' | grep -o '^guest=agenthix-computer-[^_,]*' | sort -u || true")
  return names.split('\n').flatMap((line) => {
    const id = computerIdOf(line.trim().replace(/^guest=/, ''))
    return id ? [id] : []
  })
}

const refusal = (text: string) => new Refusal('conflict', `${text} Nothing was changed.`)

/** The last guard before anything on it goes: a mistake elsewhere may leave a machine with what the Site put on it, but never costs work. */
export async function mayClear(machine: Machine, name: string, joined: string, { membershipId, loseComputers = [] }: Pick<Extract<ClusterRequest, { op: 'cluster.leave' }>, 'membershipId' | 'loseComputers'>): Promise<void> {
  if (joined !== membershipId) throw refusal(`${name} has joined a Site again since the time this is about.`)
  const there = await computersHere(machine).catch(() => { throw refusal(`Whether a Computer still runs on ${name} can't be told.`) })
  const kept = there.filter(id => !loseComputers.includes(id)).length
  if (kept) {
    throw refusal(`${kept === 1 ? 'A Computer still runs' : `${kept} Computers still run`} on ${name}, whose work may not be saved. To lose that work, run ${cmd('uninstall')} there.`)
  }
}
