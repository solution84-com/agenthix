/**
 * The tasks HQ has taken from their line and is handing to their site, until the run they were given is recorded.
 * Meanwhile the newest run the site knows for such a task is an earlier one, so its end says nothing about this start
 * (reconcileService.ts). Kept in memory: after HQ itself starts again no start is under way, and a task left
 * without its run is reconciled as any other.
 */
const MOST_MS = 5 * 60_000
const since = new Map<string, number>()

export function startBegins(taskId: string): void {
  since.set(taskId, Date.now())
}

export function startEnds(taskId: string): void {
  since.delete(taskId)
}

/** A start that takes longer than any hand-over is taken as lost, so its task is never left running with no run. */
export function startUnderWay(taskId: string): boolean {
  const at = since.get(taskId)
  return at !== undefined && Date.now() - at < MOST_MS
}
