/**
 * Computers whose project was deleted while this hq ran, by their site's row, until the site was asked to end them. A
 * restored hq would otherwise take them for ones its backup is too old to know (takeBack.ts).
 */
import { nudgeComputers } from './nudge'

const deleted = new Map<string, Set<string>>()

export function projectDeletedWith(computers: { id: string; executionSiteId: string }[]): void {
  for (const c of computers) deleted.set(c.executionSiteId, (deleted.get(c.executionSiteId) ?? new Set()).add(c.id))
  if (computers.length) nudgeComputers()
}

export const sitesToEndOn = (): string[] => [...deleted.keys()]
export const deletedOn = (siteRowId: string): string[] => [...deleted.get(siteRowId) ?? []]

export function endedOn(siteRowId: string, ids: string[]): void {
  const its = deleted.get(siteRowId)
  for (const id of ids) its?.delete(id)
  if (!its?.size) deleted.delete(siteRowId)
}
