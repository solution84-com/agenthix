import type { OperationEnd } from '../../contract'
import type { AdmitToolCall, ToolCallSettlement, ToolOperationRows } from '../operationRows'

interface Row {
  id: string
  key: string
  state: 'RUNNING' | ToolCallSettlement['state'] | OperationEnd['state']
  promoted: boolean
  settlement?: ToolCallSettlement
  end?: OperationEnd
  /** Its label: admitted in the home, then grown by what the call read. */
  places: string[]
}

export function memoryRows(): ToolOperationRows & { rows: Row[] } {
  const rows: Row[] = []
  return {
    rows,
    async admit({ idempotencyKey: key }: AdmitToolCall) {
      const pending = rows.find(r => r.key === key && r.state === 'RUNNING')
      if (pending) return { operationId: pending.id, alreadyRunning: true }
      const row: Row = { id: `op-${rows.length + 1}`, key, state: 'RUNNING', promoted: false, places: ['person:u1'] }
      rows.push(row)
      return { operationId: row.id, alreadyRunning: false }
    },
    async promote(id) { rows.find(r => r.id === id)!.promoted = true },
    async settle(id, settlement) {
      const row = rows.find(r => r.id === id)!
      row.state = settlement.state
      row.settlement = settlement
    },
    async addRead(id, read) {
      const row = rows.find(r => r.id === id)!
      row.places = [...new Set([...row.places, ...read])].sort()
      return row.places
    },
  }
}

/** An operation that answers when the test says so. */
export function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

export const tick = () => new Promise(r => setTimeout(r, 0))
