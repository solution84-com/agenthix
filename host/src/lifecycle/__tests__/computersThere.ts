/** A cluster of one machine beside a fake machine's site, with these Computers in it: as its processes and as the cluster tell them. */
import type { Machine } from '../../cluster/machine'
import type { Context } from '../../service/context'
import { recordCluster } from '../../state/installation'

export type There = { id: string; project?: string; ending?: true }
export type Computers = {
  there: There[]
  /** What does not answer: the machine's own processes, or the cluster. */
  silent: { processes?: true; cluster?: true }
  deleted: string[]
}

export function computersOn(ctx: Context, there: There[]): Computers {
  recordCluster(ctx.state, { machine: 'agenthix-1', address: '192.168.1.10' })
  const all: Computers = { there, silent: {}, deleted: [] }
  const items = (what: string) => all.there.map((c) => {
    const name = `agenthix-computer-${c.id}`
    const ending = c.ending ? { deletionTimestamp: '2026-10-14T09:00:00Z' } : {}
    return what === 'namespaces'
      ? { metadata: { name, ...(c.project ? { annotations: { 'agenthix.io/of': JSON.stringify({ projectName: c.project }) } } : {}) } }
      : { metadata: { name: 'computer', namespace: name, ...ending }, status: { phase: 'Running' } }
  })
  const machine: Pick<Machine, 'script' | 'ok'> = {
    script: async (text) => {
      if (!text.includes('guest=')) return ''
      if (all.silent.processes) throw new Error('The machine does not answer.')
      return all.there.map(c => `guest=agenthix-computer-${c.id}\n`).join('')
    },
    ok: async (command) => {
      if (all.silent.cluster) throw new Error('The cluster does not answer.')
      const [, , verb, ...rest] = command
      if (verb === 'get') return JSON.stringify({ items: items(rest[0]!) })
      if (verb === 'delete') all.deleted.push(...rest.slice(1).filter(a => !a.startsWith('--')))
      return ''
    },
  }
  ctx.machineItself = machine as Machine
  return all
}
