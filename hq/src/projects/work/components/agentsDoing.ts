import type { WorkRow } from '../workTypes'

/** What each of the project's agents is doing (H6): what it runs, or else what it is in line for or waits with. */
export function agentsDoing(rows: readonly WorkRow[]): (agentId: string) => string {
  const each = rows.flatMap(r => [r, ...r.beneath])
  return id => {
    const own = each.filter(r => r.agent?.id === id && r.state !== 'DONE')
    const running = own.filter(r => r.doing === 'running')
    if (running.length > 0) return `Running ${running[0]!.title}${running.length > 1 ? ` and ${running.length - 1} more` : ''}`
    const stopped = own.find(r => r.waitsFor || r.doing === 'needsYou')
    if (stopped) return `Waiting for an answer on ${stopped.title}`
    const inLine = own.find(r => r.doing === 'waiting')
    return inLine ? `In line to run ${inLine.title}` : 'Free'
  }
}
